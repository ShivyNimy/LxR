//go:build windows

package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"unsafe"
)

func main() {
	root := filepath.Join(os.Getenv("LOCALAPPDATA"), "Programs", "LXR")
	cmd := exec.Command(filepath.Join(root, "node.exe"), append([]string{filepath.Join(root, "launch.cjs")}, os.Args[1:]...)...)
	cmd.Dir = root
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	if err := cmd.Start(); err != nil {
		message, _ := syscall.UTF16PtrFromString("LXR did not start. Reinstall and try again. " + err.Error())
		title, _ := syscall.UTF16PtrFromString("LXR")
		syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(message)), uintptr(unsafe.Pointer(title)), 16)
	}
}
