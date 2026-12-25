package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
)

func appData() (string, error) {
	d, err := os.UserConfigDir() // ~/Library/Application Support
	return filepath.Join(d, "Tallylane"), err
}

func browsers() (all []string) {
	home, _ := os.UserHomeDir()
	for _, name := range []string{"Google Chrome", "Microsoft Edge"} {
		for _, root := range []string{"/Applications", filepath.Join(home, "Applications")} {
			all = append(all, filepath.Join(root, name+".app"))
		}
	}
	return
}

// launch lets macOS start the browser as itself. Started directly, it would count as part of Tallylane,
// and choosing a backup in Downloads would hang on a permission question.
func launch(path string, args []string) error {
	return exec.Command("/usr/bin/open", append([]string{"-n", "-a", path, "--args"}, args...)...).Run()
}

// systemOpen shows a web address in the normal browser.
func systemOpen(link string) error { return exec.Command("/usr/bin/open", link).Run() }

// detach carries on in a second process, so macOS sees Tallylane.app as finished and a click on it always starts it again.
func detach() (bool, error) {
	if os.Getenv("TALLYLANE_DETACHED") != "" {
		return false, nil
	}
	me, err := os.Executable()
	if err != nil {
		return false, err
	}
	c := exec.Command(me)
	c.Env = append(os.Environ(), "TALLYLANE_DETACHED=1")
	c.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	return true, c.Start()
}

// closeBrowser quits Tallylane's own browser: on a Mac it stays in the Dock after its last window closes.
func closeBrowser(profile string) {
	lock, err := os.Readlink(filepath.Join(profile, "SingletonLock")) // "computer-1234"
	if err != nil {
		return
	}
	pid, err := strconv.Atoi(lock[strings.LastIndex(lock, "-")+1:])
	if err != nil || pid < 2 {
		return
	}
	out, _ := exec.Command("/bin/ps", "-ww", "-o", "command=", "-p", strconv.Itoa(pid)).Output()
	if strings.Contains(string(out), "--user-data-dir="+profile) {
		syscall.Kill(pid, syscall.SIGTERM)
	}
}

func complain(text string) {
	exec.Command("/usr/bin/osascript", "-e", "on run a", "-e", `display alert "Tallylane" message (item 1 of a)`, "-e", "end run", text).Run()
}
