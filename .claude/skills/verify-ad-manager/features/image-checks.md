# Image creative checks (#9)

Routes: `/ads/<id>` image upload · Roles: Marketer · Run: seeded and AI down · Files: `FIXTURES_DIR`

## States to prove

- [ ] **No image**: Meta Ad without image → placeholder; coverage says image not checked.
- [ ] **Uploading**: upload a fixture and screenshot the progress state.
- [ ] **Wrong type**: upload the wrong-type fixture → rejected with copy, nothing stored.
- [ ] **Too large**: upload the oversized fixture → rejected with copy.
- [ ] **Text in image → Finding**: "Lose 30 lbs" overlay → Finding pointing at the image.
- [ ] **Before/after**: two-panel fixture → Platform Layer Finding.
- [ ] **Unreadable text**: no-text or noisy image → coverage gap, not "no Findings".
- [ ] **Vision model unavailable**: AI-down run, upload overlay image → coverage gap.
- [ ] **Persistence**: reload → image still attached. db: stored file path on the Ad Version.

## Acceptance criteria

- [ ] "Lose 30 lbs" overlay yields a Finding referencing the image
- [ ] Two-panel before/after image is flagged
- [ ] Image reading failure reports the gap instead of no Findings

## Journeys

None core; drive states directly.

Last live result: NOT RUN
