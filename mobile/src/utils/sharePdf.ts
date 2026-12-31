import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

/** Turns the page into an A4 PDF called `<name>.pdf` and opens the phone's share menu (WhatsApp, email, …). */
export async function sharePdf(html: string, name: string): Promise<void> {
  const margin = 32; // iPhone takes margins from here, Android from the page's @page rule
  const { base64 } = await Print.printToFileAsync({
    html,
    width: 595,
    height: 842,
    margins: { top: margin, bottom: margin, left: margin, right: margin },
    base64: true,
  });
  // The printed file has a random name, which the other person would see. It is written again rather than renamed:
  // Expo Go does not let the app touch the printed file.
  const file = new File(Paths.cache, `${name.replace(/[\\/:*?"<>|%#]/g, ' ').trim()}.pdf`);
  // intermediates: a phone low on storage may have deleted the cache folder.
  file.create({ overwrite: true, intermediates: true });
  await file.write(base64 ?? '', { encoding: 'base64' });
  await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: name });
}
