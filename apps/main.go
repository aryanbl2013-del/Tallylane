// Tallylane as an app: hands the bundled page to a window of its own on this computer.
package main

import (
	"bytes"
	_ "embed"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sync"
	"time"
)

//go:embed web/index.html
var page []byte

// The browser files everything the person writes under this address, so it must never change.
const host = "127.0.0.1:47616"

// Keeps a line open to /here while a window is open, and sends links to the person's normal browser.
const hold = `<script>navigator.locks.request('tallylane-window',()=>new Promise(()=>{window.lineToApp=new EventSource('/here')}));` +
	`document.addEventListener('click',e=>{const a=e.target.closest('a[target="_blank"]');if(a&&!e.defaultPrevented){e.preventDefault();fetch('/open',{method:'POST',body:a.href})}})</script>`

// The page refuses every connection. As an app it may talk to this program, and still to nothing else.
const (
	pageRule = "form-action 'none'"
	appRule  = "connect-src 'self'; form-action 'none'"
)

const policy = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; connect-src 'self'; " +
	"form-action 'none'; base-uri 'none'; frame-ancestors 'none'"

type app struct {
	mu   sync.Mutex
	open int
	quit time.Time // when to stop if no window is open
}

var openLink = systemOpen // tests replace it

// ours is true only for requests that Tallylane's own page makes.
func ours(r *http.Request) bool {
	return r.Header.Get("Sec-Fetch-Site") == "same-origin"
}

func (a *app) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	h.Set("Cache-Control", "no-cache")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("X-Frame-Options", "DENY")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("Content-Security-Policy", policy)
	post := r.Method == http.MethodPost && r.URL.Path == "/open"
	if r.Host != host || (r.Method != http.MethodGet && r.Method != http.MethodHead && !post) {
		http.Error(w, "Not allowed", http.StatusForbidden)
		return
	}
	switch r.URL.Path {
	case "/":
		h.Set("Content-Type", "text/html; charset=utf-8")
		b := bytes.Replace(page, []byte(pageRule), []byte(appRule), 1)
		w.Write(bytes.Replace(b, []byte("</body>"), []byte(hold+"</body>"), 1))
	case "/running": // a second start asks whether Tallylane is already open
		a.wait(20 * time.Second)
		io.WriteString(w, "tallylane")
	case "/open":
		if !post || !ours(r) || r.Header.Get("Origin") != "http://"+host {
			http.Error(w, "Not allowed", http.StatusForbidden)
			return
		}
		b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 4096))
		u, bad := url.Parse(string(b))
		if err != nil || bad != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" {
			http.Error(w, "Not a web address", http.StatusBadRequest)
			return
		}
		if openLink(u.String()) != nil {
			http.Error(w, "Could not open the link", http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	case "/here":
		if !ours(r) {
			http.Error(w, "Not allowed", http.StatusForbidden)
			return
		}
		a.count(1)
		defer func() { a.wait(8 * time.Second); a.count(-1) }()
		h.Set("Content-Type", "text/event-stream")
		io.WriteString(w, ": open\n\n")
		http.NewResponseController(w).Flush()
		<-r.Context().Done()
	default:
		http.NotFound(w, r)
	}
}

func (a *app) count(n int) {
	a.mu.Lock()
	a.open += n
	if n > 0 {
		a.quit = time.Time{} // the window is here, so stop waiting for it
	}
	a.mu.Unlock()
}

func (a *app) wait(d time.Duration) {
	a.mu.Lock()
	if t := time.Now().Add(d); t.After(a.quit) {
		a.quit = t
	}
	a.mu.Unlock()
}

func (a *app) finished() bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.open == 0 && time.Now().After(a.quit)
}

func running() bool {
	c := http.Client{Timeout: 2 * time.Second}
	r, err := c.Get("http://" + host + "/running")
	if err != nil {
		return false
	}
	defer r.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(r.Body, 16))
	return string(b) == "tallylane"
}

func dataDir() (string, error) {
	if d := os.Getenv("TALLYLANE_DATA"); d != "" { // tests keep away from real entries
		return d, nil
	}
	return appData()
}

// openWindow shows Tallylane in Chrome or Edge, apart from the person's normal browser.
func openWindow(dir string) error {
	for _, path := range browsers() {
		if _, err := os.Stat(path); err != nil {
			continue
		}
		args := []string{"--app=http://" + host + "/", "--user-data-dir=" + filepath.Join(dir, "window"), "--window-size=1280,900",
			"--no-first-run", "--no-default-browser-check", "--disable-background-mode", "--disable-sync"}
		if t := os.Getenv("TALLYLANE_TEST_PORT"); t != "" {
			args = append(args, "--remote-debugging-port="+t, "--headless=new")
		}
		if launch(path, args) == nil {
			return nil
		}
	}
	return errors.New("Tallylane needs Google Chrome or Microsoft Edge, and neither was found on this computer.")
}

func run() error {
	dir, err := dataDir()
	if err == nil {
		err = os.MkdirAll(dir, 0o700)
	}
	if err != nil {
		return errors.New("Tallylane couldn't open its folder.")
	}
	if running() {
		return openWindow(dir)
	}
	if left, err := detach(); left || err != nil {
		return err
	}
	l, err := net.Listen("tcp", host)
	if err != nil {
		if running() { // two starts at the same moment
			return openWindow(dir)
		}
		return errors.New("Another program is using the address Tallylane needs (" + host + "). Close it and open Tallylane again.")
	}
	a := &app{}
	a.wait(time.Minute)
	go http.Serve(l, a)
	if err := openWindow(dir); err != nil {
		return err
	}
	for !a.finished() {
		time.Sleep(500 * time.Millisecond)
	}
	closeBrowser(filepath.Join(dir, "window"))
	return nil
}

func main() {
	if err := run(); err != nil {
		complain(err.Error())
		os.Exit(1)
	}
}
