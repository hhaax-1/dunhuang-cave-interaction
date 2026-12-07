import './notebook-reader.css';

export function setupNotebookReader(getItems) {
  const paper = document.querySelector('#paper');
  const trigger = document.querySelector('#notebook-toggle');
  const dialog = document.createElement('dialog');
  dialog.id = 'notebook-reader';
  dialog.setAttribute('aria-labelledby', 'reader-title');
  dialog.innerHTML = `
    <div class="reader-scroll">
      <section class="reader-sheet">
        <div class="reader-ink">
          <header><h2 id="reader-title">纹样手记</h2><button type="button" autofocus aria-label="收起手记">×</button></header>
          <div class="reader-items" tabindex="0" aria-label="已采集的纹样"></div>
        </div>
      </section>
      <i class="reader-rod left" aria-hidden="true"></i><i class="reader-rod right" aria-hidden="true"></i>
    </div>`;
  document.querySelector('#experience').append(dialog);
  trigger.setAttribute('aria-controls', dialog.id);
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-expanded', 'false');
  const scroll = dialog.querySelector('.reader-scroll');
  const list = dialog.querySelector('.reader-items');
  let motions = [], closing = false;

  function open() {
    if (dialog.open) return;
    list.replaceChildren();
    for (const item of getItems()) {
      const figure = document.createElement('figure');
      const image = new Image();
      image.src = item.thumbnail;
      image.alt = '';
      const label = document.createElement('figcaption');
      label.textContent = item.name;
      figure.append(image, label);
      if (item.note) {
        const note = document.createElement('p');
        note.textContent = item.note;
        figure.append(note);
      }
      list.append(figure);
    }
    if (!list.childElementCount) list.textContent = '尚未采集纹样';
    list.scrollTop = 0;
    const rect = paper.getBoundingClientRect();
    // Extend the handscroll horizontally while keeping the existing motif card size.
    scroll.style.setProperty('--reader-width', rect.width * 2.7 + 'px');
    scroll.style.setProperty('--reader-height', rect.width * 1.6 + 'px');
    dialog.showModal();
    trigger.setAttribute('aria-expanded', 'true');
    const center = scroll.getBoundingClientRect();
    const dx = rect.x + rect.width / 2 - center.x - center.width / 2;
    const dy = rect.y + rect.height * .15 - center.y - center.height / 2;
    const scale = rect.width * .9 / center.height;
    const origin = `translate(${dx}px,${dy}px) rotate(-90deg) scale(${scale})`;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    function animate(el, frames) {
      motions.push(el.animate(frames, { duration: reduced ? 1 : 1050, fill: 'both' }));
    }
    const ease = 'cubic-bezier(.4,0,.2,1)';
    paper.classList.add('reader-rolling');
    animate(paper, [
      {clipPath:'inset(0)', opacity:1, easing:ease},
      {clipPath:'inset(0 0 79% 0)', opacity:1, offset:.23},
      {clipPath:'inset(0 0 79% 0)', opacity:0, offset:.27},
      {opacity:0}
    ]);
    const roller = paper.querySelector('.scroll-roller-bottom');
    animate(roller, [{transform:'translateY(0)', easing:ease}, {transform:`translateY(${-rect.height*.79}px)`, offset:.23}, {transform:`translateY(${-rect.height*.79}px)`}]);
    for (const el of paper.querySelectorAll('.paper-heading, #paper-content')) {
      animate(el, [{opacity:1},{opacity:0,offset:.13},{opacity:0}]);
    }
    animate(scroll, [
      {transform:origin,opacity:0}, {transform:origin,opacity:0,offset:.22},
      {transform:origin,opacity:1,offset:.26,easing:ease},
      {transform:`translate(${dx*.48}px,${dy*.68}px) rotate(-47deg) scale(${(scale+1)/2})`,offset:.42,easing:'ease-out'},
      {transform:'none',opacity:1,offset:.59},{transform:'none',opacity:1}
    ]);
    const folded = 'inset(0 50%)';
    const openSheet = 'inset(0 6.4% 0 7.9%)';
    animate(dialog.querySelector('.reader-sheet'), [
      {clipPath:folded},{clipPath:folded,offset:.56,easing:ease},{clipPath:openSheet,offset:.96},{clipPath:openSheet}
    ]);
    for (const rod of dialog.querySelectorAll('.reader-rod')) {
      const together = rod.classList.contains('left') ? 'translateX(42%)' : 'translateX(-43.5%)';
      animate(rod,[
        {transform:together,opacity:1},
        {transform:together,opacity:1,offset:.56,easing:ease},
        {transform:'none',opacity:1,offset:.96},
        {transform:'none',opacity:1}
      ]);
    }
    animate(dialog.querySelector('.reader-ink'), [{opacity:0},{opacity:0,offset:.78},{opacity:1}]);
    animate(dialog, [{backgroundColor:'transparent'},{backgroundColor:'rgba(28,19,11,.36)',offset:.65},{backgroundColor:'rgba(28,19,11,.36)'}]);
  }

  async function close() {
    if (!dialog.open || closing) return;
    closing = true;
    motions.forEach(animation => animation.reverse());
    await Promise.allSettled(motions.map(animation => animation.finished));
    dialog.close();
    motions.forEach(animation => animation.cancel());
    motions = [];
    paper.classList.remove('reader-rolling');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.focus({preventScroll:true});
    closing = false;
  }

  trigger.onclick = open;
  dialog.querySelector('button').onclick = close;
  dialog.onclick = event => { if (event.target === dialog) close(); };
  dialog.oncancel = event => { event.preventDefault(); close(); };
  dialog.onkeydown = event => { if (event.key === 'Escape') event.stopPropagation(); };
}
