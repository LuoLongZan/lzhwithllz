// Package handler serves the same public album and mailbox to both sites.
package handler

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"image/jpeg"
	"io"
	"log"
	"mime"
	"net/http"
	"os"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode/utf16"

	"github.com/go-git/go-billy/v5/memfs"
	git "github.com/go-git/go-git/v5"
	"github.com/go-git/go-git/v5/config"
	"github.com/go-git/go-git/v5/plumbing"
	"github.com/go-git/go-git/v5/plumbing/object"
	"github.com/go-git/go-git/v5/plumbing/transport"
	gitssh "github.com/go-git/go-git/v5/plumbing/transport/ssh"
	"github.com/go-git/go-git/v5/storage/memory"
	"golang.org/x/crypto/ssh"
)

const (
	repoURL       = "https://github.com/LuoLongZan/lzhwithllz.git"
	pushURL       = "ssh://git@ssh.github.com:443/LuoLongZan/lzhwithllz.git"
	githubHostKey = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl"
	branch        = "refs/heads/main"
	indexPath     = "memories/index.json"
	maxBody       = 2410000
)

var validID = regexp.MustCompile("^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$")
var invalid = errors.New("invalid input")
var conflict = errors.New("changed on another device")
var full = errors.New("album full")

type record struct {
	ID      string `json:"id"`
	Date    int64  `json:"date"`
	Version int    `json:"version"`
	Caption string `json:"caption,omitempty"`
	Author  string `json:"author,omitempty"`
	Text    string `json:"text,omitempty"`
	Size    int    `json:"size,omitempty"`
}
type collection struct {
	Photos  []record `json:"photos"`
	Letters []record `json:"letters"`
}
type change struct {
	Action  string `json:"action"`
	ID      string `json:"id"`
	Version int    `json:"version"`
	Caption string `json:"caption"`
	Author  string `json:"author"`
	Text    string `json:"text"`
	JPEG    []byte `json:"jpeg"`
}

func photoPath(id string) string { return "memories/photos/" + id + ".jpg" }
func units(s string) int         { return len(utf16.Encode([]rune(s))) }

func (c *change) validate() error {
	if !validID.MatchString(c.ID) {
		return invalid
	}
	c.Text = strings.TrimSpace(c.Text)
	c.Caption = strings.TrimSpace(c.Caption)
	switch c.Action {
	case "addPhoto":
		cfg, err := jpeg.DecodeConfig(bytes.NewReader(c.JPEG))
		if err != nil || cfg.Width < 1 || cfg.Height < 1 || cfg.Width > 1920 || cfg.Height > 1920 || len(c.JPEG) > 1800000 {
			return invalid
		}
		img, err := jpeg.Decode(bytes.NewReader(c.JPEG))
		if err != nil {
			return invalid
		}
		// Only store decoded pixels, never an arbitrary uploaded file or its metadata.
		var buf bytes.Buffer
		if err = jpeg.Encode(&buf, img, &jpeg.Options{Quality: 90}); err != nil {
			return invalid
		}
		c.JPEG = buf.Bytes()
	case "editPhoto":
		if units(c.Caption) > 60 {
			return invalid
		}
	case "addLetter", "editLetter":
		if c.Text == "" || units(c.Text) > 300 || (c.Author != "LLZ" && c.Author != "LZH") {
			return invalid
		}
	case "deletePhoto", "deleteLetter":
	default:
		return invalid
	}
	return nil
}

func (d *collection) apply(c change) error {
	items := &d.Letters
	if strings.HasSuffix(c.Action, "Photo") {
		items = &d.Photos
	}
	idx := -1
	for i, v := range *items {
		if v.ID == c.ID {
			idx = i
			break
		}
	}
	if strings.HasPrefix(c.Action, "add") {
		if idx >= 0 || c.Version != 0 {
			return conflict
		}
		entry := record{ID: c.ID, Date: time.Now().UnixMilli(), Version: 1}
		if c.Action == "addPhoto" {
			entry.Size = len(c.JPEG)
			size := entry.Size
			for _, v := range d.Photos {
				size += v.Size
			}
			if size > 64*1024*1024 || len(d.Photos) >= 500 {
				return full
			}
		} else {
			if len(d.Letters) >= 2000 {
				return full
			}
			entry.Author = c.Author
			entry.Text = c.Text
		}
		*items = append([]record{entry}, *items...)
		return nil
	}
	if idx < 0 || c.Version != (*items)[idx].Version {
		return conflict
	}
	v := &(*items)[idx]
	switch c.Action {
	case "editPhoto":
		v.Caption = c.Caption
		v.Version++
	case "editLetter":
		v.Author = c.Author
		v.Text = c.Text
		v.Version++
	case "deletePhoto", "deleteLetter":
		*items = append((*items)[:idx], (*items)[idx+1:]...)
	default:
		return invalid
	}
	return nil
}

// A warm instance keeps the latest shallow checkout in RAM. GitHub is the durable store.
type store struct {
	mu                sync.Mutex
	repo              *git.Repository
	checked           time.Time
	readURL, writeURL string
	auth              func() (transport.AuthMethod, error)
}

var shared = &store{readURL: repoURL, writeURL: pushURL, auth: deployKey}

func deployKey() (transport.AuthMethod, error) {
	raw, err := base64.StdEncoding.DecodeString(os.Getenv("MEMORIES_DEPLOY_KEY"))
	if err != nil || len(raw) == 0 {
		return nil, errors.New("missing key")
	}
	auth, err := gitssh.NewPublicKeys("git", raw, "")
	if err != nil {
		return nil, err
	}
	host, _, _, _, err := ssh.ParseAuthorizedKey([]byte(githubHostKey))
	if err != nil {
		return nil, err
	}
	auth.HostKeyAlgorithms = []string{host.Type()}
	auth.HostKeyCallback = ssh.FixedHostKey(host)
	return auth, nil
}
func (s *store) checkout(ctx context.Context, write bool) error {
	if s.repo != nil {
		if !write && time.Since(s.checked) < 4*time.Second {
			return nil
		}
		remote, err := s.repo.Remote("origin")
		if err != nil {
			return err
		}
		refs, err := remote.ListContext(ctx, &git.ListOptions{})
		if err != nil {
			return err
		}
		current, err := s.repo.Head()
		if err != nil {
			return err
		}
		for _, ref := range refs {
			if ref.Name() == branch && current.Hash() == ref.Hash() {
				s.checked = time.Now()
				return nil
			}
		}
		s.repo = nil
	}
	repo, err := git.CloneContext(ctx, memory.NewStorage(), memfs.New(), &git.CloneOptions{
		URL: s.readURL, ReferenceName: plumbing.ReferenceName(branch), SingleBranch: true, Depth: 1, Tags: git.NoTags,
	})
	if err != nil {
		return err
	}
	s.repo = repo
	s.checked = time.Now()
	return nil
}
func readFile(tree *git.Worktree, path string) ([]byte, error) {
	f, err := tree.Filesystem.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	return io.ReadAll(f)
}
func stage(tree *git.Worktree, path string, data []byte) error {
	f, err := tree.Filesystem.Create(path)
	if err != nil {
		return err
	}
	_, err = f.Write(data)
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	_, err = tree.Add(path)
	return err
}
func (s *store) commit(ctx context.Context, tree *git.Worktree, c change, index []byte) error {
	auth, err := s.auth()
	if err != nil {
		return err
	}
	switch c.Action {
	case "addPhoto":
		if err = tree.Filesystem.MkdirAll("memories/photos", 0755); err == nil {
			err = stage(tree, photoPath(c.ID), c.JPEG)
		}
	case "deletePhoto":
		_, err = tree.Remove(photoPath(c.ID))
	}
	if err != nil {
		return err
	}
	if err = stage(tree, indexPath, index); err != nil {
		return err
	}
	_, err = tree.Commit("Memories: "+c.Action, &git.CommitOptions{Author: &object.Signature{
		Name: "LZH and LLZ", Email: "memories@users.noreply.github.com", When: time.Now().UTC(),
	}})
	if err != nil {
		return err
	}
	return s.repo.PushContext(ctx, &git.PushOptions{RemoteURL: s.writeURL, Auth: auth, RefSpecs: []config.RefSpec{branch + ":" + branch}})
}
func (s *store) run(ctx context.Context, c *change, photo string) ([]byte, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for attempt := 0; attempt < 2; attempt++ {
		if err := s.checkout(ctx, c != nil); err != nil {
			return nil, fmt.Errorf("sync: %w", err)
		}
		tree, err := s.repo.Worktree()
		if err != nil {
			return nil, err
		}
		if photo != "" {
			return readFile(tree, photoPath(photo))
		}
		data, err := readFile(tree, indexPath)
		if err != nil {
			return nil, err
		}
		if c == nil {
			return data, nil
		}
		var state collection
		if err = json.Unmarshal(data, &state); err != nil || state.Photos == nil || state.Letters == nil {
			return nil, errors.New("bad index")
		}
		if err = state.apply(*c); err != nil {
			return nil, err
		}
		data, err = json.MarshalIndent(state, "", "  ")
		if err != nil {
			return nil, err
		}
		data = append(data, '\n')
		if err = s.commit(ctx, tree, *c, data); err == nil {
			s.checked = time.Now()
			return data, nil
		}
		// Discard unpushed changes. A concurrent commit can be retried against the new head.
		s.repo = nil
		if !errors.Is(err, git.ErrNonFastForwardUpdate) && !strings.Contains(err.Error(), "non-fast-forward") && !strings.Contains(err.Error(), "cannot lock ref") {
			return nil, fmt.Errorf("publish: %w", err)
		}
	}
	return nil, conflict
}
func Handler(w http.ResponseWriter, r *http.Request) { shared.ServeHTTP(w, r) }

func (s *store) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	h.Set("Cache-Control", "no-store")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Vary", "Origin")
	origin := r.Header.Get("Origin")
	switch origin {
	case "https://luolongzan.github.io", "https://llzwithlzh.cn", "https://www.llzwithlzh.cn", "https://llzwithlzh-xlpzwjkm.edgeone.dev":
		h.Set("Access-Control-Allow-Origin", origin)
	case "":
	default:
		w.WriteHeader(403)
		return
	}
	h.Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
	h.Set("Access-Control-Allow-Headers", "Content-Type")
	h.Set("Access-Control-Max-Age", "600")
	var c *change
	photo := r.URL.Query().Get("photo")
	switch r.Method {
	case "OPTIONS":
		w.WriteHeader(204)
		return
	case "GET":
		if photo != "" && !validID.MatchString(photo) {
			w.WriteHeader(400)
			return
		}
	case "POST":
		if origin == "" {
			w.WriteHeader(403)
			return
		}
		typ, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
		if typ != "application/json" || photo != "" {
			w.WriteHeader(415)
			return
		}
		if r.ContentLength > maxBody {
			w.WriteHeader(413)
			return
		}
		dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBody))
		dec.DisallowUnknownFields()
		c = new(change)
		if dec.Decode(c) != nil || dec.Decode(new(any)) != io.EOF || c.validate() != nil {
			w.WriteHeader(400)
			return
		}
	default:
		w.WriteHeader(405)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 32*time.Second)
	defer cancel()
	data, err := s.run(ctx, c, photo)
	switch {
	case errors.Is(err, conflict):
		w.WriteHeader(409)
		return
	case errors.Is(err, full):
		w.WriteHeader(507)
		return
	case errors.Is(err, os.ErrNotExist) && photo != "":
		w.WriteHeader(404)
		return
	case err != nil:
		log.Printf("memory sync failed: %v", err)
		w.WriteHeader(503)
		return
	}
	if photo != "" {
		h.Set("Content-Type", "image/jpeg")
	} else {
		h.Set("Content-Type", "application/json; charset=utf-8")
	}
	w.Write(data)
}
