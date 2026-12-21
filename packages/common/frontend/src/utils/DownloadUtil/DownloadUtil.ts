export class DownloadUtil {
  public static datasetFilename(label: string): string {
    const withoutExtension = label.trim().replace(/\.[^.]+$/, '');
    const safeLabel = withoutExtension.replace(/[^a-zA-Z0-9._-]+/g, '_');
    let start = 0;
    let end = safeLabel.length;

    while (safeLabel[start] === '.') {
      start++;
    }
    while (end > start && safeLabel[end - 1] === '.') {
      end--;
    }

    const trimmedLabel = safeLabel.slice(start, end).slice(0, 80);
    return `${trimmedLabel || 'alignment'}.fasta`;
  }
}
