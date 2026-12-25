package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func ask(a *app, method, path, body string, set func(*http.Request)) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, "http://"+host+path, strings.NewReader(body))
	if set != nil {
		set(r)
	}
	w := httptest.NewRecorder()
	a.ServeHTTP(w, r)
	return w
}

func own(r *http.Request) {
	r.Header.Set("Sec-Fetch-Site", "same-origin")
	r.Header.Set("Origin", "http://"+host)
}

func TestPage(t *testing.T) {
	w := ask(&app{}, "GET", "/", "", nil)
	got := w.Body.String()
	if w.Code != 200 || strings.Count(got, hold) != 1 || strings.Count(got, appRule) != 1 {
		t.Fatal("the page did not get its two changes", w.Code)
	}
	if back := strings.Replace(strings.Replace(got, hold, "", 1), appRule, pageRule, 1); back != string(page) {
		t.Error("something else in the page changed")
	}
	for _, p := range []string{"/nope", "/../main.go", "/web/index.html", "/index.html"} {
		if w := ask(&app{}, "GET", p, "", nil); w.Code != 404 {
			t.Error(p, w.Code)
		}
	}
}

func TestStrangers(t *testing.T) {
	if w := ask(&app{}, "GET", "/", "", func(r *http.Request) { r.Host = "evil.example" }); w.Code != 403 {
		t.Error("other host", w.Code)
	}
	if w := ask(&app{}, "POST", "/", "", own); w.Code != 403 {
		t.Error("post", w.Code)
	}
	if w := ask(&app{}, "GET", "/here", "", func(r *http.Request) { r.Header.Set("Sec-Fetch-Site", "cross-site") }); w.Code != 403 {
		t.Error("other site", w.Code)
	}
}

func TestLinks(t *testing.T) {
	defer func() { openLink = systemOpen }()
	var opened []string
	openLink = func(s string) error { opened = append(opened, s); return nil }
	if w := ask(&app{}, "POST", "/open", "https://example.com/a?b=c", own); w.Code != 204 {
		t.Error("link", w.Code)
	}
	for _, bad := range []string{"", "file:///etc/passwd", "javascript:alert(1)", "-a Calculator", "https:", "https://a b", "https://x/" + strings.Repeat("a", 5000)} {
		if w := ask(&app{}, "POST", "/open", bad, own); w.Code != 400 {
			t.Errorf("%.20q got %d", bad, w.Code)
		}
	}
	for name, set := range map[string]func(*http.Request){
		"no headers": nil,
		"another site": func(r *http.Request) {
			r.Header.Set("Sec-Fetch-Site", "cross-site")
			r.Header.Set("Origin", "https://evil.example")
		},
		"another port": func(r *http.Request) { own(r); r.Header.Set("Origin", "http://127.0.0.1:1") },
		"other host":   func(r *http.Request) { own(r); r.Host = "evil.example" },
	} {
		if w := ask(&app{}, "POST", "/open", "https://example.com", set); w.Code != 403 {
			t.Error(name, w.Code)
		}
	}
	if len(opened) != 1 || opened[0] != "https://example.com/a?b=c" {
		t.Error("opened", opened)
	}
}

func TestStaysWhileOpen(t *testing.T) {
	a := &app{}
	if !a.finished() {
		t.Fatal("nothing open, no wait: should be finished")
	}
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { r.Host = host; own(r); a.ServeHTTP(w, r) }))
	defer s.Close()
	a.wait(time.Minute) // as at the start, before the window is there
	r, err := http.Get(s.URL + "/here")
	if err != nil {
		t.Fatal(err)
	}
	io.ReadFull(r.Body, make([]byte, 8))
	if a.finished() {
		t.Error("finished while a window is open")
	}
	r.Body.Close()
	time.Sleep(200 * time.Millisecond)
	a.mu.Lock()
	open, left := a.open, time.Until(a.quit)
	a.mu.Unlock()
	if open != 0 || left < 7*time.Second || left > 8*time.Second {
		t.Errorf("after closing: open %d, stops in %v", open, left)
	}
}
