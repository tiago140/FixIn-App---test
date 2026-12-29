// Abre a janela de impressão do navegador com o PDF; se o navegador não deixar, abre o PDF em outra aba.
export async function imprimirPdf(endereco) {
  try {
    const r = await fetch(endereco, { cache: 'no-store' });
    if (!r.ok || !(r.headers.get('content-type') || '').includes('pdf')) throw new Error('falha');
    const url = URL.createObjectURL(await r.blob());
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    f.src = url;
    f.onload = () => {
      try { f.contentWindow.focus(); f.contentWindow.print(); }
      catch { window.open(url, '_blank'); }
      setTimeout(() => { URL.revokeObjectURL(url); f.remove(); }, 60000);
    };
    document.body.appendChild(f);
  } catch {
    window.open(endereco, '_blank');
  }
}
