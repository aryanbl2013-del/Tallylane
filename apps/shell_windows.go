package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"unsafe"
)

func appData() (string, error) {
	d, err := os.UserCacheDir() // %LocalAppData%
	return filepath.Join(d, "Tallylane"), err
}

func browsers() (all []string) {
	for _, exe := range []string{`Google\Chrome\Application\chrome.exe`, `Microsoft\Edge\Application\msedge.exe`} {
		for _, env := range []string{"ProgramFiles", "ProgramFiles(x86)", "LocalAppData"} {
			if root := os.Getenv(env); root != "" {
				all = append(all, filepath.Join(root, exe))
			}
		}
	}
	return
}

func launch(path string, args []string) error {
	c := exec.Command(path, args...)
	if err := c.Start(); err != nil {
		return err
	}
	return c.Process.Release()
}

// systemOpen shows a web address in the normal browser.
func systemOpen(link string) error {
	return launch(filepath.Join(os.Getenv("SystemRoot"), "System32", "rundll32.exe"), []string{"url.dll,FileProtocolHandler", link})
}

func detach() (bool, error) { return false, nil } // Windows starts Tallylane.exe again on every double-click

func closeBrowser(string) {} // Chrome and Edge close with their last window here

func complain(text string) {
	t, _ := syscall.UTF16PtrFromString(text)
	title, _ := syscall.UTF16PtrFromString("Tallylane")
	const errorIcon = 0x10
	syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(t)), uintptr(unsafe.Pointer(title)), errorIcon)
}
