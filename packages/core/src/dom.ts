/** Markup the renderer made (its texts are escaped), as nodes. Parsed apart from the page, so nothing in it can run. */
export const nodesOf = (html: string): ChildNode[] => Array.from(new DOMParser().parseFromString(`<body>${html}`, 'text/html').body.childNodes);
