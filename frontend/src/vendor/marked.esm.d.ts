// Types for the parts of the vendored marked 14.1.3 that src/explainers uses.
export interface MarkedOptions { gfm?: boolean; breaks?: boolean; async?: false }
export const marked: {
  parse(src: string, options?: MarkedOptions): string;
  parseInline(src: string, options?: MarkedOptions): string;
  setOptions(options: MarkedOptions): void;
};
