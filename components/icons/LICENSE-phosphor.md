MIT License

Copyright (c) 2023 Phosphor Icons

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

---

## Attribution in this project

The path data in `phosphor.ts` is taken verbatim from **Phosphor Icons**,
`@phosphor-icons/core@2.1.1` (assets `duotone/`, `regular/` and `fill/`), by
Helena Zhang and Tobias Fried — https://phosphoricons.com,
https://github.com/phosphor-icons/core.

It is vendored rather than fetched so the app draws icons with no network and no
runtime icon dependency. The artwork is not modified: the app renders it on the
24-unit grid through a coordinate transform in `pack.tsx`, and chooses the tone
of the duotone secondary layer from the theme palette.
