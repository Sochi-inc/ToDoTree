# Graph Report - ToDoTree  (2026-11-30)

## Corpus Check
- 14 files · ~41,839 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 391 nodes · 1196 edges · 19 communities (18 shown, 1 thin omitted)
- Extraction: 94% EXTRACTED · 6% INFERRED · 0% AMBIGUOUS · INFERRED: 70 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Layout, rendering and export
- Node actions and undo history
- Drive and folder backup
- Docs, CI and design concepts
- Storage and multi-tab sync
- package.json
- Ids, cleaning and templates
- Clipboard, dates and Markdown
- Node card
- Local server and installable app
- Feature test suite (features.js)
- Folder server test
- Fuzz test suite
- Guided test suite (run.js)
- Drive test suite
- Folder test suite
- Benchmark
- Test browser launcher

## God Nodes (most connected - your core abstractions)
1. `index.html (ToDoTree single-file app)` - 236 edges
2. `bindUI()` - 47 edges
3. `render()` - 39 edges
4. `scheduleSave()` - 32 edges
5. `finishEdit()` - 30 edges
6. `DEVELOPMENT.md (development notes)` - 27 edges
7. `keydown event handler` - 26 edges
8. `commit()` - 21 edges
9. `driveRestore()` - 20 edges
10. `toast()` - 20 edges

## Surprising Connections (you probably didn't know these)
- `Single index.html file constraint` --rationale_for--> `index.html (ToDoTree single-file app)`  [EXTRACTED]
  DEVELOPMENT.md → index.html
- `Node text via textContent (never innerHTML)` --references--> `updateNode()`  [INFERRED]
  DEVELOPMENT.md → index.html
- `Focus on a branch (F / Shift+F, breadcrumbs)` --references--> `setFocus()`  [INFERRED]
  README.md → index.html
- `Focus on a branch (F / Shift+F, breadcrumbs)` --references--> `focusUp()`  [INFERRED]
  README.md → index.html
- `Dependencies (wait for, dashed arrows)` --references--> `startPick()`  [INFERRED]
  README.md → index.html

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Multi-tab persistence and conflict flow** — index_save, index_readstored, index_adoptstored, index_onremotesave, index_showconflict, index_dbset, index_dbget, index_readrev [EXTRACTED 1.00]
- **Export pipeline (runExport serializers)** — index_runexport, index_tomd, index_toopml, index_tomm, index_tomermaid, index_toics, index_scenesvg, index_scenepng [EXTRACTED 1.00]
- **Hash-gated automatic backup fan-out from save()** — index_save, index_driveschedulebackup, index_folderschedulebackup, index_drivebackup, index_folderbackup, index_backuphash, index_backuptext [INFERRED 0.95]

## Communities (19 total, 1 thin omitted)

### Community 0 - "Layout, rendering and export"
Cohesion: 0.07
Nodes (65): Bubble repulsion and ceiling (relax, BUBBLE, CEIL), Data model (data / trees / templates / node), Export/import formats (JSON, Markdown, OPML, FreeMind, Mermaid, ICS, images), Focus mode (single branch with breadcrumbs), Rendering performance techniques, Repulsion priority rank (root > manual > automatic, FROZEN locked), Plain-SVG scene export from computed styles, index.html (ToDoTree single-file app) (+57 more)

### Community 1 - "Node actions and undo history"
Cohesion: 0.13
Nodes (55): Every model change goes through commit()/mutate(), Node card edits as one undo step, Structurally-shared snapshot history (snapCache), abortGestures(), addNode(), addSibling(), ancestors(), bindExport() (+47 more)

### Community 2 - "Drive and folder backup"
Cohesion: 0.11
Nodes (44): Google Drive backup (drive.file scope, GIS token flow), authError(), backupHash(), backupText(), backupTrees(), bindDrive(), bindFolder(), closeDrive() (+36 more)

### Community 3 - "Docs, CI and design concepts"
Cohesion: 0.08
Nodes (42): GitHub Actions Test workflow, Job: Firefox/WebKit matrix (npm run test:browsers), Job: Chrome (all suites, npm test), DEVELOPMENT.md (development notes), Accessible tree semantics (role=tree / treeitem), Node dependencies ("Wait for…"), Design tokens and visual styles (CSS custom properties), 28px grid snapping (GRID, Alt = free) (+34 more)

### Community 4 - "Storage and multi-tab sync"
Cohesion: 0.21
Nodes (20): Storage and multi-tab conflict protocol, adoptStored(), applyLook(), contentHash(), dbGet(), dbSet(), fit(), hashStr() (+12 more)

### Community 5 - "package.json"
Cohesion: 0.10
Nodes (19): author, contributors, description, devDependencies, playwright, license, name, private (+11 more)

### Community 6 - "Ids, cleaning and templates"
Cohesion: 0.19
Nodes (19): Globally unique node ids with remap, bindTemplates(), clean(), cleanTag(), cleanTemplate(), cloneFresh(), closeTemplates(), countNodes() (+11 more)

### Community 7 - "Clipboard, dates and Markdown"
Cohesion: 0.20
Nodes (17): Dual-format clipboard (Markdown + application/x-todotree+json), Repeating tasks (advanceRepeat), addDays(), advanceRepeat(), applyDone(), bindClipboard(), copySel(), daysBetween() (+9 more)

### Community 8 - "Node card"
Cohesion: 0.30
Nodes (15): addItems(), addTag(), bindCard(), cardNode(), fillCard(), hasKids(), itemsCount(), openCard() (+7 more)

### Community 9 - "Local server and installable app"
Cohesion: 0.14
Nodes (11): ref_http, allowedHosts, CFG, FILE, fs, http, MANIFEST, path (+3 more)

### Community 10 - "Feature test suite (features.js)"
Cohesion: 0.15
Nodes (8): fs, helpers(), { launch, name: browserName }, nodePath, os, root, { spawn }, tmp()

### Community 11 - "Folder server test"
Cohesion: 0.17
Nodes (9): ref_child_process, cfgFile, fs, hadCfg, { launch }, nodePath, os, root (+1 more)

### Community 12 - "Fuzz test suite"
Cohesion: 0.27
Nodes (11): launch(), check(), diff(), { launch }, nodePath, outline(), rng(), run() (+3 more)

### Community 13 - "Guided test suite (run.js)"
Cohesion: 0.18
Nodes (6): ref_os, fs, { launch }, nodePath, os, path

### Community 14 - "Drive test suite"
Cohesion: 0.20
Nodes (7): fakeDrive(), st, fs, html, indexPath, { launch }, nodePath

### Community 15 - "Folder test suite"
Cohesion: 0.29
Nodes (5): ref_fs, fs, indexPath, { launch }, nodePath

### Community 16 - "Benchmark"
Cohesion: 0.33
Nodes (5): ref_path, { launch }, nodePath, SIZES, THROTTLE

### Community 17 - "Test browser launcher"
Cohesion: 0.50
Nodes (3): playwright, name, pw

## Knowledge Gaps
- **65 isolated node(s):** `name`, `version`, `private`, `license`, `author` (+60 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 87 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `index.html (ToDoTree single-file app)` connect `Layout, rendering and export` to `Node actions and undo history`, `Drive and folder backup`, `Docs, CI and design concepts`, `Storage and multi-tab sync`, `Ids, cleaning and templates`, `Clipboard, dates and Markdown`, `Node card`?**
  _High betweenness centrality (0.540) - this node is a cross-community bridge._
- **Why does `DEVELOPMENT.md (development notes)` connect `Docs, CI and design concepts` to `Layout, rendering and export`, `Node actions and undo history`, `Drive and folder backup`, `Storage and multi-tab sync`, `Ids, cleaning and templates`, `Clipboard, dates and Markdown`?**
  _High betweenness centrality (0.424) - this node is a cross-community bridge._
- **What connects `name`, `version`, `private` to the rest of the system?**
  _65 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Layout, rendering and export` be split into smaller, more focused modules?**
  _Cohesion score 0.07327001356852103 - nodes in this community are weakly interconnected._
- **Should `Node actions and undo history` be split into smaller, more focused modules?**
  _Cohesion score 0.12727272727272726 - nodes in this community are weakly interconnected._
- **Should `Drive and folder backup` be split into smaller, more focused modules?**
  _Cohesion score 0.10993657505285412 - nodes in this community are weakly interconnected._
- **Should `Docs, CI and design concepts` be split into smaller, more focused modules?**
  _Cohesion score 0.08246225319396051 - nodes in this community are weakly interconnected._