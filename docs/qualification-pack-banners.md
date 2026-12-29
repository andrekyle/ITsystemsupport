# Qualification pack banners

Artwork was generated with the built-in image generation tool, then saved as optimized WebP assets in `public/figures/qualifications/`. Titles and SAQA numbers are live HTML. Default titles follow the pack name; custom banner titles are preserved independently. Rendering applies to all existing and newly uploaded packs.

SAQA IDs have a separate optional field in the pack editor and upload dialog. The ID is saved as `saqaId` in the existing shared pack metadata, appears above the banner title, remains searchable and is passed to course creation. Existing names such as `SAQA ID 101321 Training & Development Practitioner` display without the prefix; editing them prefills the ID and saves a clean name. An empty ID field removes the tile label. Custom banner text is also displayed without a leading SAQA ID.

Use a tile's pencil button to edit the banner text or replace its image, with a live preview. Headings balance and scale to two complete lines. A manual newline controls the split. The editor accepts PNG, JPEG and WebP images up to 10 MB, optimizes them to 1600 pixels, and saves the image and title with the pack metadata. Clearing the title or choosing **Use default image** restores the automatic presentation. These controls keep existing pack files and audience permissions.

`src/lib/qualificationTile.ts` selects artwork from the qualification name or SAQA ID. Unrecognised subjects use the general professional management image. Future uploads automatically receive a tile using this artwork library; uploading does not make an image generation API call.

## Generation prompts

Software banner prompt:

> Create a photorealistic professional education website card banner, wide landscape approximately 3:1 composition. Subject: Software Developer qualification, South African adult professional Black software developer in a modern office writing code on large monitors, authentic realistic workplace photography, polished cinematic editorial lighting, charcoal/slate blue palette. Main person and monitors on the RIGHT two thirds. LEFT third dark charcoal with subtle gradient and empty space for website HTML heading. No text, no letters, no numbers, no logos or watermarks. Full bleed image only.

The remaining banners used this shared prompt, substituting each subject below:

> Create a photorealistic professional education website card banner, wide landscape approximately 3:1 composition. Subject: [subject]. Polished cinematic editorial photography, realistic people and hands, charcoal/slate blue palette, optimistic and professional. Main people and work scene in RIGHT two thirds. LEFT third dark charcoal subtle gradient empty space for HTML heading. No text, no letters, no numbers, no logos, no watermarks, no UI frame. Full bleed image only.

| Asset | Subject |
| --- | --- |
| `ai.webp` | AI Software Developer qualification: Black South African woman AI engineer collaborating with colleague in a modern AI lab, realistic monitors showing abstract neural network visualisation, natural office setting |
| `supply-chain.webp` | Supply Chain Practitioner qualification: Black South African logistics professional and colleague in an organised distribution warehouse, tablet, shelves, parcel handling, authentic workplace |
| `business-admin.webp` | Business Administration Services qualification: Black South African woman office administrator coordinating documents and a laptop with a colleague at a bright professional office desk |
| `new-venture.webp` | New Venture Creation Level 2 qualification: young Black South African small business founder serving a customer at a modern small retail shop with packaging and a laptop, authentic entrepreneurship |
| `management.webp` | Generic Management qualification: diverse South African professional team led by a Black woman manager in a modern boardroom discussing a project, authentic collaborative leadership |
| `venture-growth.webp` | New Venture Creation Level 4 qualification: Black South African entrepreneur and business partner planning expansion of a small enterprise at a worktable with product samples and a laptop, mature growing business |

Run `node scripts/test-qualification-tiles-browser.mjs` to check the existing qualifications, automatic new-pack rendering, asset loading, permissions, navigation and responsive layout.

## Text-free replacements for the three selected tiles

Only Office Administrator (102161), Training & Development Practitioner (101321), and Contact Centre Manager (99687) received replacement backgrounds. Existing artwork for all other qualifications is unchanged. The built-in image-generation tool used the user's three-tile screenshot as its reference, retaining the original scenes, people, framing and colours as closely as possible. Outputs were converted to 1400px-wide WebP files without compositional changes.

These three assets use `-clean.webp` filenames to avoid stale image caches. Their legacy saved custom images are bypassed at display time; other packs' custom images are unaffected. Newly uploaded custom images save `bannerImageVersion: 1` and remain supported. Original saved images are not deleted by the display fallback.

### office-administrator-clean.webp

Saved asset: `public/figures/qualifications/office-administrator-clean.webp`.

Final prompt:

> EDIT / FAITHFUL RECREATION from the attached screenshot reference. Recreate ONLY the background PHOTOGRAPH from the LEFT tile, Office Administrator: a curly-haired woman in a navy blazer and white blouse leaning forward at an office meeting table showing a printed chart to a smiling Black male colleague on her right; other seated colleagues, laptop, blue binders and small green plant, glass office windows and mountain view. The screenshot contains three different tiles: use ONLY this specified tile as your reference. Output ONE wide 2.5:1 landscape photograph, not the screenshot or a UI card. Keep the original people, faces, clothing, poses, expressions, camera angle, office setting, props, lighting, dark charcoal left side and photographic composition as close as possible. Extend/inpaint naturally where screenshot text covers the photograph. Most photo detail on the right, quiet dark space on left. Remove ALL text from the image, including faint ghosted text, SAQA numbers, white headings, labels and watermark lettering. Do not include the lower white card section, borders, buttons, icons, captions, UI, letters, digits, or logos. Blank papers or abstract chart shapes only, absolutely no writing. The sole intended change from the original photo is removing all lettering and UI.

### training-development-clean.webp

Saved asset: `public/figures/qualifications/training-development-clean.webp`.

Final prompt:

> EDIT / FAITHFUL RECREATION from the attached screenshot reference. Recreate ONLY the background PHOTOGRAPH from the MIDDLE tile, Training & Development Practitioner: a brown-haired woman wearing a navy blazer standing and gesturing during a workplace training discussion, diverse seated adult colleagues around a laptop at the table, green plant, bright glass office windows and mountain view. The screenshot contains three different tiles: use ONLY this specified tile as your reference. Output ONE wide 2.5:1 landscape photograph, not the screenshot or a UI card. Keep the original people, faces, clothing, poses, expressions, camera angle, office setting, props, lighting, dark charcoal left side and photographic composition as close as possible. Extend/inpaint naturally where screenshot text covers the photograph. Most photo detail on the right, quiet dark space on left. Remove ALL text from the image, including faint ghosted text, SAQA numbers, white headings, labels and watermark lettering. Do not include the lower white card section, borders, buttons, icons, captions, UI, letters, digits, or logos. Blank papers or abstract chart shapes only, absolutely no writing. The sole intended change from the original photo is removing all lettering and UI.

### contact-centre-clean.webp

Saved asset: `public/figures/qualifications/contact-centre-clean.webp`.

Final prompt:

> EDIT / FAITHFUL RECREATION from the attached screenshot reference. Recreate ONLY the background PHOTOGRAPH from the RIGHT tile, Contact Centre Manager: an Indian/South Asian woman in a navy blazer leaning forward and coaching two Black call-centre agents wearing headsets, man seated on left and woman on right, open laptop and green plant on desk, glass office windows and mountain view. The screenshot contains three different tiles: use ONLY this specified tile as your reference. Output ONE wide 2.5:1 landscape photograph, not the screenshot or a UI card. Keep the original people, faces, clothing, poses, expressions, camera angle, office setting, props, lighting, dark charcoal left side and photographic composition as close as possible. Extend/inpaint naturally where screenshot text covers the photograph. Most photo detail on the right, quiet dark space on left. Remove ALL text from the image, including faint ghosted text, SAQA numbers, white headings, labels and watermark lettering. Do not include the lower white card section, borders, buttons, icons, captions, UI, letters, digits, or logos. Blank papers or abstract chart shapes only, absolutely no writing. The sole intended change from the original photo is removing all lettering and UI.
