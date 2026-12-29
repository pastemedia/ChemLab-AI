// Built by package.py in a temporary directory containing the production site.
package main

import (
	"embed"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"mime"
	"net"
	"net/http"
	"os/exec"
	"runtime"
	"time"
)

//go:embed all:dist
var assets embed.FS

const address = "127.0.0.1:47325"

func main() {
	noBrowser := flag.Bool("no-browser", false, "print the lab URL without opening a browser")
	flag.Parse()
	site, err := fs.Sub(assets, "dist")
	if err != nil {
		log.Fatal(err)
	}
	listener, err := net.Listen("tcp4", address)
	if err != nil {
		log.Fatalf("Cannot start ChemLab. Close any other ChemLab launcher and retry. %v", err)
	}
	mime.AddExtensionType(".js", "text/javascript; charset=utf-8")
	mime.AddExtensionType(".wasm", "application/wasm")
	files := http.FileServer(http.FS(site))
	server := http.Server{ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 60 * time.Second, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != address {
			http.Error(w, "Invalid host", http.StatusForbidden)
			return
		}
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if r.URL.Path == "/api/chemmcp" {
			http.Error(w, "Python service not installed", http.StatusServiceUnavailable)
			return
		}
		files.ServeHTTP(w, r)
	})}
	url := "http://" + address + "/"
	fmt.Println("ChemLab AI is running at", url)
	fmt.Println("Keep this window open while using the lab. Press Ctrl+C to stop.")
	if !*noBrowser {
		go func() {
			var cmd *exec.Cmd
			switch runtime.GOOS {
			case "windows":
				cmd = exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", url)
			case "darwin":
				cmd = exec.Command("/usr/bin/open", url)
			default:
				cmd = exec.Command("xdg-open", url)
			}
			if err := cmd.Run(); err != nil {
				log.Print("Open the address above in your browser.")
			}
		}()
	}
	log.Fatal(server.Serve(listener))
}
