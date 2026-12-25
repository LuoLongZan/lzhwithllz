package handler

import (
	"bytes"
	"encoding/json"
	"image"
	"image/jpeg"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	"github.com/go-git/go-git/v5/plumbing/transport"
)

const sampleID = "fd27d8bb-25c8-4bd4-99aa-11b35aed1ae0"

func localRepo(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	run := func(args ...string) {
		cmd := exec.Command("git", args...)
		cmd.Dir = dir
		if b, err := cmd.CombinedOutput(); err != nil {
			t.Fatal(err, string(b))
		}
	}
	run("init", "-b", "main")
	if err := os.Mkdir(filepath.Join(dir, "memories"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, indexPath), []byte(`{"photos":[],"letters":[]}`), 0644); err != nil {
		t.Fatal(err)
	}
	run("add", indexPath)
	run("-c", "user.name=Test", "-c", "user.email=test@example.org", "-c", "commit.gpgsign=false", "commit", "-m", "initial")
	remote := filepath.Join(t.TempDir(), "origin.git")
	run("clone", "--bare", ".", remote)
	return remote
}
func testStore(remote string) *store {
	return &store{readURL: remote, writeURL: remote, auth: func() (transport.AuthMethod, error) { return nil, nil }}
}
func call(t *testing.T, s *store, method, path string, body any, want int) []byte {
	t.Helper()
	b, _ := json.Marshal(body)
	req := httptest.NewRequest(method, "https://llzwithlzh.cn/api/memories"+path, bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Origin", "https://luolongzan.github.io")
	w := httptest.NewRecorder()
	s.ServeHTTP(w, req)
	if w.Code != want {
		t.Fatalf("expected %d got %d %s", want, w.Code, w.Body.String())
	}
	return w.Body.Bytes()
}
func TestCrossDevice(t *testing.T) {
	repo := localRepo(t)
	a, b := testStore(repo), testStore(repo)
	call(t, a, "OPTIONS", "", nil, 204)
	call(t, a, "POST", "", change{Action: "addLetter", ID: sampleID, Text: "你好", Author: "LLZ"}, 200)
	if !bytes.Contains(call(t, b, "GET", "", nil, 200), []byte("你好")) {
		t.Fatal("letter missing")
	}
	edit := change{Action: "editLetter", ID: sampleID, Version: 1, Text: "圣诞快乐", Author: "LZH"}
	call(t, b, "POST", "", edit, 200)
	call(t, a, "POST", "", edit, 409)
	call(t, a, "POST", "", change{Action: "deleteLetter", ID: sampleID, Version: 2}, 200)
	if bytes.Contains(call(t, testStore(repo), "GET", "", nil, 200), []byte(sampleID)) {
		t.Fatal("delete failed")
	}
	var jpg bytes.Buffer
	jpeg.Encode(&jpg, image.NewRGBA(image.Rect(0, 0, 32, 20)), nil)
	call(t, b, "POST", "", change{Action: "addPhoto", ID: sampleID, JPEG: jpg.Bytes()}, 200)
	if _, err := jpeg.Decode(bytes.NewReader(call(t, testStore(repo), "GET", "?photo="+sampleID, nil, 200))); err != nil {
		t.Fatal(err)
	}
	call(t, a, "POST", "", change{Action: "editPhoto", ID: sampleID, Version: 1, Caption: "我的照片"}, 200)
	call(t, b, "POST", "", change{Action: "deletePhoto", ID: sampleID, Version: 1}, 409)
	call(t, b, "POST", "", change{Action: "deletePhoto", ID: sampleID, Version: 2}, 200)
	call(t, testStore(repo), "GET", "?photo="+sampleID, nil, 404)
}
func TestInvalidInput(t *testing.T) {
	s := testStore("")
	for _, c := range []change{
		{Action: "addPhoto", ID: sampleID, JPEG: []byte("not an image")},
		{Action: "addLetter", ID: sampleID, Author: "LLZ", Text: "   "},
		{Action: "addLetter", ID: sampleID, Author: "bad", Text: "Hi"},
		{Action: "editPhoto", ID: sampleID, Caption: string(bytes.Repeat([]byte("字"), 61))},
		{Action: "deleteLetter", ID: "abc"},
		{Action: "unknown", ID: sampleID},
	} {
		call(t, s, "POST", "", c, 400)
	}
}
