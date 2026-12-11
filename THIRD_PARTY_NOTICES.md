# Third-Party Notices

HemoLens bundles the following open-source components locally. No component is
loaded from a third-party CDN at runtime. The full license texts are included in
the `licenses/` directory.

| Component | Version | License | Copyright / project | Purpose in HemoLens | Local path |
| --- | --- | --- | --- | --- | --- |
| Apache ECharts | 5.6.0 | Apache License 2.0 | Copyright 2017-2024 The Apache Software Foundation | MCV × RDW map and evidence-match bar chart | `public/vendor/echarts.min.js` |
| Lucide | 0.468.0 | ISC | Copyright (c) Lucide Contributors; portions from Feather / Cole Bemis | Interface icons | `public/vendor/lucide.min.js` |
| Manrope | Variable (latin subset) | SIL Open Font License 1.1 | Copyright 2018 The Manrope Project Authors | Sans-serif interface typeface | `public/assets/fonts/manrope-latin-variable.woff2` |
| IBM Plex Mono | 400 / 500 | SIL Open Font License 1.1 | Copyright 2017 IBM Corp. | Numeric / monospaced interface text | `public/assets/fonts/plex-mono-400.woff2`, `plex-mono-500.woff2` |
| Newsreader | Variable (latin subset) | SIL Open Font License 1.1 | Copyright 2020 The Newsreader Project Authors | Editorial / display serif typeface | `public/assets/fonts/newsreader-latin-wght-normal.woff2`, `newsreader-latin-wght-italic.woff2` |

## License files

- Apache ECharts: `licenses/echarts-APACHE-2.0.txt` and `licenses/echarts-NOTICE.txt`
- Lucide: `licenses/lucide-ISC.txt`
- Manrope: `licenses/manrope-OFL-1.1.txt`
- IBM Plex Mono: `licenses/ibm-plex-OFL-1.1.txt`
- Newsreader: `licenses/newsreader-OFL-1.1.txt`

## Source links

- Apache ECharts: <https://github.com/apache/echarts>
- Lucide: <https://github.com/lucide-icons/lucide>
- Manrope: <https://github.com/sharanda/manrope>
- IBM Plex: <https://github.com/IBM/plex>
- Newsreader: <https://github.com/productiontype/Newsreader>
- Fontsource (font subsets): <https://fontsource.org/>

## Notes

- ECharts and Lucide are served as minified local copies. No modifications to
  their license notices were made.
- Font files are latin subsets copied locally; the SIL Open Font License permits
  embedding and redistribution with the accompanying license text.
- HemoLens has no runtime npm dependencies. The Node server uses only the Node.js
  standard library.
- The educational / clinical content of HemoLens is original project material and
  is not derived from a proprietary clinical decision-support product.
