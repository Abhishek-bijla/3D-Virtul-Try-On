# Changes

## 1.1.0 (2026-12-26)

**Body and face**
- Body shapes from Google's GNM Body, and 12 builds of real people (Body > Real builds).
- A second face reader (GNM Landmarks Regressor) adds 624 points of the head. On a measured head the mean error fell from 1.68 to 1.41 mm with one photo and from 1.36 to 1.20 mm with three.
- Finer shading in the folds of the skin, computed with Blender.

**Safety of your work**
- The three versions before the last save are kept, and can be opened.
- Backup files with a checksum. Deleting a twin or a look can be undone.
- Updates are checked file by file before they replace anything, and `rollback.bat` goes back.

**Security**
- Strict Content Security Policy and other headers, checks of the host name and the origin, path checks, limits for reports, photos and connections.
- Photos are recognised by their content, and pictures that would unpack to a giant are refused.

**Speed**
- 18% less data on the first visit and 43% less after that. Small files are answered in 0.3 ms.
- The pictures for "Before and after" are made one at a time, so the longest freeze after the start is about 60% shorter.
- The same file is never loaded twice at once, lists draw only what can be seen, and typing in the search redraws once.

**Use**
- Light and dark mode, messages with undo, checks while the form is filled in, clear screens with Try again when something fails.
- No WCAG 2.2 AA fault that axe can find, in any tab and both themes. Everything works with the keyboard, tabs keep their place, and less motion and more contrast are respected.
- Works on phones held sideways.
