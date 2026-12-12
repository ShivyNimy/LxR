//go:build windows

// Per-user installer. The release tool appends a standard ZIP to this GUI program.
//
package main

import (
	"archive/zip"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"unsafe"
)

func prompt(message string, style uintptr) uintptr {
	text, _ := syscall.UTF16PtrFromString(message)
	title, _ := syscall.UTF16PtrFromString("LXR • Setup")
	answer, _, _ := syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(text)), uintptr(unsafe.Pointer(title)), style)
	return answer
}
func copyFile(r io.Reader, dest string) error {
	out, err := os.OpenFile(dest, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0600)
	if err != nil {
		return err
	}
	_, err = io.Copy(out, r)
	closeErr := out.Close()
	if err != nil {
		return err
	}
	return closeErr
}
func install(root string) error {
	file, err := os.Executable()
	if err != nil {
		return err
	}
	archive, err := zip.OpenReader(file)
	if err != nil {
		return err
	}
	defer archive.Close()
	parent := filepath.Dir(root)
	if err = os.MkdirAll(parent, 0700); err != nil {
		return err
	}
	stage, err := os.MkdirTemp(parent, "LXR-install-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(stage)
	for _, f := range archive.File {
		if !filepath.IsLocal(f.Name) || !f.Mode().IsRegular() {
			return errors.New("invalid archive entry")
		}
		path := filepath.Join(stage, f.Name)
		if err = os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			return err
		}
		in, err := f.Open()
		if err != nil {
			return err
		}
		err = copyFile(in, path)
		in.Close()
		if err != nil {
			return err
		}
	}
	if _, err := os.Stat(filepath.Join(stage, "LXR.exe")); err != nil {
		return err
	}
	backup := stage + ".previous"
	upgrade := false
	if _, err = os.Stat(root); err == nil {
		if _, err = os.Stat(filepath.Join(root, "launch.cjs")); err != nil {
			return errors.New("installation directory is in use")
		}
		if err = os.Rename(root, backup); err != nil {
			return err
		}
		upgrade = true
	}
	if err = os.Rename(stage, root); err != nil {
		if upgrade {
			os.Rename(backup, root)
		}
		return err
	}
	if upgrade {
		os.RemoveAll(backup)
	}
	menu := filepath.Join(os.Getenv("APPDATA"), "Microsoft", "Windows", "Start Menu", "Programs")
	if err = os.MkdirAll(menu, 0700); err != nil {
		return err
	}
	exe, err := os.Open(filepath.Join(root, "LXR.exe"))
	if err != nil {
		return err
	}
	defer exe.Close()
	return copyFile(exe, filepath.Join(menu, "LXR.exe"))
}
func main() {
	root := filepath.Join(os.Getenv("LOCALAPPDATA"), "Programs", "LXR")
	if prompt("Install or update LXR for your Windows account?\n\n"+root+"\n\nClose LXR first. Local profiles are stored separately. A WebGL 2 browser is required.", 36) != 6 {
		return
	}
	if err := install(root); err != nil {
		prompt("Setup failed: "+err.Error(), 16)
		return
	}
	if prompt("LXR is installed. Launch now?", 36) == 6 {
		exec.Command(filepath.Join(root, "LXR.exe")).Start()
	}
}
