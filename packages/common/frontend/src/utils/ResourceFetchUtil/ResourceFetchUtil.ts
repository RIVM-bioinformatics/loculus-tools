import { UrlUtil } from '../UrlUtil';

export class ResourceFetchUtil {
  public static async fetchText(url: string, label: string, signal?: AbortSignal): Promise<string> {
    if (!UrlUtil.isValidResourceUrl(url)) {
      throw new Error(`Invalid ${label} URL.`);
    }

    const response = await fetch(url, signal ? { signal } : undefined);
    if (!response.ok) {
      throw new Error(`${label} fetch failed (${response.status})`);
    }
    return await response.text();
  }
}
