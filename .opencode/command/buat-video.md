---
description: Buat episode baru "In This Town" — tulis episode.json (formula cerita 4 babak), generate VO/SRT, commit & push, lalu push render ke Kaggle GPU
agent: build
---

Buat episode baru serial analog horror **"In This Town"** dari brief berikut:

$ARGUMENTS

Jika `$ARGUMENTS` kosong, gunakan episode saat ini di `src/config/episode.json` sebagai acuan gaya,
lalu tulis cerita 4 babak baru yang segar dengan `episode_id` baru.

Baca `AGENTS.md` dan patuhi semua aturannya. Kerjakan **semua langkah A–D di bawah ini secara otomatis
sampai selesai** tanpa menunggu konfirmasi tambahan. Hanya berhenti dan laporkan error asli bila benar-benar
blocked (mis. kredensial git/Kaggle tidak tersedia).

## A. Tulis ulang `src/config/episode.json`

- Wajib: `episode_id` unik (mis. `in-this-town-hollowbrook-last-bus`), `series: "In This Town"`, `title`, `fps: 30`,
  `resolution: { "width": 1080, "height": 1920 }`, `voice: "en-US-ChristopherNeural"`, `rate: "-8%"`,
  `volume: "+0%"`, `vo_padding_sec: 0.4`, `lead_in_sec`, `tail_sec`, lalu **tepat 4 beat** berurutan:
  `intro`, `rules` (tepat 2), `outro`. Total runtime **25–35 detik**.
- **Formula cerita 4 babak (wajib, BUKAN daftar aturan datar):** daftar aturan datar ("Rule 1: ..., Rule 2: ...")
  **DILARANG**. Setiap episode adalah cerita dengan urutan tetap:
  1. `intro` — `act: "hook"`, `cam_anchor_intro`: Hook (0–3 detik), premis aneh yang langsung menarik rasa penasaran.
  2. `rules[0]` — `act: "escalation"`, `rule_id: "rule_01"`, `sign_model: "sign_rule_01"`, `cam_anchor_01`:
     Escalation, tokoh mengalami momen di mana aturan dilanggar atau terasa salah.
  3. `rules[1]` — `act: "twist"`, `rule_id: "rule_02"`, `sign_model: "sign_rule_02"`, `cam_anchor_02`:
     Twist, fakta tersembunyi yang membalik makna aturan/premis.
  4. `outro` — `act: "cold_ending"`, `cam_anchor_outro`: Cold Ending, kalimat penutup pendek yang menggantung.
- **Field tiap beat (wajib):** `act`, `title` (pendek, dipakai di papan tanda), `vo_line` (narasi lisan),
  `subtitle_text`, `camera_preset`, `sfx_cues` (`name`, `file`, `at` detik relatif awal beat, `volume`).
  Beat aturan (`rules`) juga wajib: `rule_id`, `sign_model`, `sign_text` (isi papan tanda kapital, pendek).
- **Bahasa & setting (wajib):** semua `vo_line`, `subtitle_text`, dan `sign_text` HARUS ditulis dalam
  **bahasa Inggris natural yang pendek, dingin, dan punchy** — jangan pernah menulis narasi atau subtitle
  dalam bahasa Indonesia. Nama kota fiksi selalu **Hollowbrook** dan disebut secara konsisten di intro,
  beats, dan outro (jangan pakai nama kota lain).
- **Subtitle sinematik cepat (wajib):** `subtitle_text` berisi cue-cue pendek dipisah `\n`; **setiap baris
  = satu cue 2–4 kata, ≤ 36 karakter**. `gen_vo_srt.py` menolak cue di luar 2–4 kata dan membakar cue satu
  per satu secara berurutan sesuai bobot karakter. Jangan menaruh heading di subtitle — pakai `title` +
  `sign_text` untuk papan tanda.
- **Durasi & kepadatan VO:** jaga seluruh VO kira-kira **60–85 kata** untuk 4 beat supaya episode mendarat di
  **25–35 detik** (termasuk lead-in, padding 0.4 s per beat, dan tail). Kalimat pendek dan enak dibacakan TTS.
  Hindari angka/akronim yang sulit diucapkan TTS (tulis "two thirteen A M", bukan "2:13AM").
- SFX yang dikenal skema: `ambient_hum`, `streetlight_buzz`, `bell_toll`, `bus_brake_hiss`, `distant_horn`,
  `door_knock`, `door_creak` (file di `public/audio/sfx/`; kalau file tidak ada, notebook melewatinya tanpa gagal).
- Pertahankan `sign_model` `sign_rule_01` / `sign_rule_02` agar GLB `public/models/sign_rule_XX.glb` tetap terpakai.

## B. Generate VO, SRT, dan timing

Jalankan:

```powershell
python scripts/gen_vo_srt.py
```

- Pastikan selesai tanpa error dan `output/vo.mp3`, `output/rules.srt`, `output/timing.json` ter-update.
  Script memvalidasi urutan 4 babak, jumlah cue 2–4 kata, dan total 25–35 detik.
- Verifikasi di `output/timing.json`: setiap beat memenuhi `beat_duration == vo_duration + vo_padding_sec`
  (0.4 s) dan `end - start == beat_duration`; `total_frames` = durasi × 30 fps; total 25–35 s.
  Jangan mengedit file `output/*` secara manual — selalu regenerate lewat script.
- Validasi ringan (tanpa render 3D): jalankan `npm run build` dan pastikan sukses. Jangan jalankan Blender
  atau render frame penuh di laptop.

## C. Commit & push ke GitHub

1. Cek `git remote get-url origin` dan branch aktif (harus `main`).
2. Pastikan `DEFAULT_REPO_URL` di sel `config` `kaggle/render_notebook.ipynb` sama dengan URL remote
   (tanpa kredensial) dan `REPO_BRANCH` sama dengan branch yang di-push. Jika berbeda, perbarui notebook
   sebelum commit.
3. `git add -A`, lalu pastikan hanya file yang benar yang ter-stage: `src/config/episode.json`,
   `output/vo.mp3`, `output/rules.srt`, `output/timing.json` (plus perubahan kode/dokumen lain bila ada).
   Jangan pernah commit `node_modules/`, `dist/`, `.cache/`, `output/frames/`, `output/final.mp4`,
   `output/kaggle/`, atau log — cek `.gitignore`.
4. Commit dengan pesan deskriptif, mis. `episode: <judul> (<episode_id>)`, lalu `git push origin main`.
   Kaggle akan meng-clone repo dari GitHub, jadi push ini **harus** berhasil sebelum langkah D.

## D. Push render ke Kaggle GPU

1. Pastikan `~/.kaggle/kaggle.json` ada dan `kaggle/kernel-metadata.json` valid (`id`,
   `code_file: "render_notebook.ipynb"`, `enable_gpu: true`, `enable_internet: true`).
2. Jalankan:

```powershell
kaggle kernels push -p ./kaggle
```

3. Setelah push berhasil, catat kernel id dari metadata (`jidancuy/in-this-town-render`) dan tampilkan
   cara memantau & mengunduh hasilnya:

```powershell
kaggle kernels status jidancuy/in-this-town-render
kaggle kernels logs jidancuy/in-this-town-render
kaggle kernels output jidancuy/in-this-town-render -p ./output/kaggle
```

- Halaman web output: `https://www.kaggle.com/code/jidancuy/in-this-town-render/output`
- Hasil akhir: `final.mp4` (1080×1920, 30 FPS, VO + SFX yang tersedia + subtitle terbakar dari `rules.srt`),
  bersama `rules.srt`, `timing.json`, dan `vo.mp3` di folder unduhan.

## Laporan akhir

Tampilkan ringkasan singkat: `episode_id`, judul, 4 babak (hook / escalation / twist / cold ending) beserta
durasi tiap beat, total durasi dan jumlah frame, hash commit yang sudah di-push, status `kaggle kernels push`,
serta perintah monitoring dan unduhan di atas.
