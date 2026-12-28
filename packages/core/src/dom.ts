/** Markup from figureSVG as nodes. The renderer escapes every value of a .dg (test/escape.test.ts); this does not clean anything. */
export const nodesOf = (html: string): ChildNode[] => Array.from(new DOMParser().parseFromString(`<body>${html}`, 'text/html').body.childNodes);
