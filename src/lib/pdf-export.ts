// PDF экспорт dashboard — dynamic import (zero initial bundle)
// B-08: jspdf + html2canvas загружаются ТОЛЬКО при нажатии кнопки

/** Экспорт DOM-элемента как PDF (A4, landscape) */
export async function exportDashboardPdf(
  element: HTMLElement,
  filename = 'rom-dashboard.pdf',
): Promise<void> {
  // Dynamic import — загружаем только при вызове
  const [{ default: jsPDF }, { default: html2canvas }] = await Promise.all([
    import('jspdf'),
    import('html2canvas'),
  ]);

  // Рендерим DOM в canvas
  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: '#ffffff',
  });

  const imgData = canvas.toDataURL('image/png');
  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();

  // Заголовок
  pdf.setFontSize(14);
  pdf.text('ROM Progress Dashboard', 14, 14);

  // Дата
  pdf.setFontSize(9);
  pdf.setTextColor(150);
  pdf.text(`Exported: ${new Date().toLocaleDateString('ru-RU')}`, 14, 20);

  // Изображение dashboard
  const imgW = pageW - 28;
  const imgH = (canvas.height / canvas.width) * imgW;
  const finalH = Math.min(imgH, pageH - 30);

  pdf.addImage(imgData, 'PNG', 14, 24, imgW, finalH);

  // Footer
  pdf.setFontSize(8);
  pdf.setTextColor(180);
  pdf.text('PLEMYA Wellness AI System', 14, pageH - 6);

  pdf.save(filename);
}
