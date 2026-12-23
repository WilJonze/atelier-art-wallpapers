# Atelier

Atelier curates public-domain museum masterpieces and automatically turns them into daily phone wallpapers.

## Language

### Catalog & Provenance

**Artwork**:
A single public-domain painting, print, or work of fine art sourced from a **Museum Archive**, complete with provenance metadata and a high-resolution image.
_Avoid_: Photo, picture, item, image, piece

**Museum Archive**:
An external public-domain institutional collection (Art Institute of Chicago, Cleveland Museum of Art, or The Metropolitan Museum of Art) from which **Artworks** are retrieved.
_Avoid_: Provider, feed, source API, scraper

**Curated Collection**:
A named thematic grouping of **Artworks** (such as Impressionism, Japanese Ukiyo-e, or Iconic Masterpieces) used for browsing or driving **Daily Rotation**.
_Avoid_: Category, album, genre, bucket

**Curated Highlight**:
A pre-verified iconic **Artwork** bundled with Atelier so the app opens immediately with famous works even before live **Museum Archive** requests finish.
_Avoid_: Fallback item, dummy art, seed data

### Wallpaper Studio & Composition

**Wallpaper Studio**:
The interactive full-screen workspace where a user previews an **Artwork** behind a simulated phone clock, chooses a **Framing Style** and **Display Target**, and applies or saves it.
_Avoid_: Detail modal, editor, preview screen

**Framing Style**:
How an **Artwork** is composed onto the phone's screen dimensions: full-bleed center crop (**Fill**), uncropped inside an archival border (**Museum Matte**), or uncropped over a softened background (**Ambient Blur**).
_Avoid_: Crop mode, layout mode, aspect mode, template

**Display Target**:
Which Android surface receives an applied wallpaper: **Home Screen**, **Lock Screen**, or **Both**.
_Avoid_: Screen type, destination, wallpaper slot

**Placard**:
The optional museum-style caption (title, artist, and date) rendered unobtrusively near the bottom of a composed wallpaper.
_Avoid_: Watermark, label, footer text, overlay text

### Daily Rotation & Personal Collection

**Today's Masterpiece**:
The single featured **Artwork** presented on the Today tab for the current calendar day.
_Avoid_: Hero image, daily pick, featured item

**Daily Rotation**:
The scheduled 24-hour background refresh that selects the next unseen **Artwork** from the **Rotation Queue**, composes it with the user's **Framing Style** and **Placard** settings, and applies it to the **Display Target**.
_Avoid_: Cron job, background sync, auto-changer

**Rotation Queue**:
The ordered list of eligible **Artworks** (from the chosen **Curated Collection** or **Favorites**) synchronized for **Daily Rotation**, excluding works already in recent **Wallpaper History**.
_Avoid_: Playlist, buffer, cache list

**Favorites**:
The user's saved **Artworks**, which can also serve as the source pool for **Daily Rotation**.
_Avoid_: Bookmarks, likes, saved items

**Wallpaper History**:
The chronological log of **Artworks** previously applied to the device, recording whether each came from manual application or **Daily Rotation**.
_Avoid_: Audit log, recent list, past wallpapers
