// css-select 5 expects domutils 3's isTag export. Remove this adapter once
// web-ext's Cheerio stack supports domutils 4 directly.
export * from "domutils-fixed";
export { isTag } from "domhandler";
