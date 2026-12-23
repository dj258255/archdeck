# archdeck-core

The engine of [archdeck](https://www.npmjs.com/package/archdeck): text grammar in, laid-out architecture diagram or ERD out. Runs in browsers and Node, no runtime dependencies.

```js
import { layout, parse, figureSVG } from 'archdeck-core';

const spec = parse(`fig a "Hello"
node web "Web" icon=screen
node db "DB" icon=storage
web -> db "SQL"`);
const svg = figureSVG(layout(spec).figure);
```

In a page, without a build step:

```html
<script src="archdeck.min.js"></script>
<pre class="dg">fig a "Hello"
node web "Web" icon=screen</pre>
```

`archdeck-core/element` registers `<archdeck-figure>`. Icon packs: `archdeck-core/packs/lucide`, `/tabler`, `/logo`.

Bundled: Pretendard (OFL-1.1), Lucide (ISC), Tabler Icons (MIT), Simple Icons (CC0-1.0). License files are in `fonts/` and `icon-packs/`. Product logos are trademarks of their owners.

## License

[Apache-2.0](LICENSE)
