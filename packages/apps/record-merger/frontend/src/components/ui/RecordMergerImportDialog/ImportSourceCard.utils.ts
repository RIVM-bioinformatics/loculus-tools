import { ResourceFetchUtil } from '@rivm-loculus-tools/common-frontend/utils/ResourceFetchUtil';

export enum IMPORT_TAB {
  DROP = 0,
  URL = 1,
  PASTE = 2,
}

export type ImportSourceValue = {
  files: FileList | null;
  tab: IMPORT_TAB;
  text: string;
  urlText: string;
};

export const createInitialImportSourceValue = (): ImportSourceValue => ({
  files: null,
  tab: IMPORT_TAB.DROP,
  text: '',
  urlText: '',
});

export const resolveImportSourceTexts = async (
  source: ImportSourceValue,
  label: string,
  multiple = false,
): Promise<string[]> => {
  if (source.tab === IMPORT_TAB.DROP && source.files && source.files.length > 0) {
    const selectedFiles = multiple ? Array.from(source.files) : [source.files[0]];
    return await Promise.all(selectedFiles.map(async (file) => await file.text()));
  }
  if (source.tab === IMPORT_TAB.URL && source.urlText.trim()) {
    const urls = multiple
      ? source.urlText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
      : [source.urlText.trim()];
    return await Promise.all(urls.map(async (url) => await ResourceFetchUtil.fetchText(url, label)));
  }
  if (source.tab === IMPORT_TAB.PASTE && source.text.trim()) {
    return [source.text.trim()];
  }
  return [];
};
