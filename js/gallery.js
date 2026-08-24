import {
  collection,
  query,
  orderBy,
  limit,
  startAfter,
  getDocs
} from 'https://www.gstatic.com/firebasejs/9.23.0/firebase-firestore.js';

import {
  firebaseAvailable as firebaseAvailableBinding,
  firestore as fbFirestoreBinding
} from './firebase-loader.js';

const GALLERY_PAGE_SIZE = 6;
const galleryRoot = document.getElementById('galleryRoot');
const filterSelect = document.getElementById('filterType');
const loadMoreBtn = document.getElementById('loadMore');

let lastFirestoreDoc = null;
let loading = false;
let currentFilter = 'all';
let demoItems = null;
let demoLoaded = false;

function isFirebaseReady() {
  return Boolean(firebaseAvailableBinding && fbFirestoreBinding);
}

async function waitForFirebase(timeoutMs = 8000) {
  const start = Date.now();
  const delay = ms => new Promise(r => setTimeout(r, ms));

  while (Date.now() - start < timeoutMs) {
    if (isFirebaseReady()) return true;
    await delay(100);
  }

  return isFirebaseReady();
}

function clearGallery() {
  if (galleryRoot) galleryRoot.innerHTML = '';
}

function showError(message) {
  clearGallery();
  const p = document.createElement('p');
  p.textContent = message;
  p.style.color = '#8b1e1e';
  galleryRoot.appendChild(p);
}

function renderItems(items) {
  if (!galleryRoot) return;

  const fragment = document.createDocumentFragment();

  items.forEach(item => {
    const article = document.createElement('article');
    article.className = 'media-item';

    const mediaWrap = document.createElement('div');
    const type = item.type || (item.publicUrl && item.publicUrl.includes('video') ? 'video' : 'image');

    if (type === 'image') {
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.alt = item.alt || item.title || '';
      img.src = item.publicUrl || item.src || item.thumbnailUrl || '';
      img.onerror = () => {
        img.style.display = 'none';
      };
      mediaWrap.appendChild(img);
    } else if (type === 'video') {
      if (item.thumbnailUrl) {
        const poster = document.createElement('img');
        poster.loading = 'lazy';
        poster.alt = item.title || 'Video';
        poster.src = item.thumbnailUrl;
        poster.style.cursor = 'pointer';
        poster.onerror = () => {
          poster.style.display = 'none';
        };
        poster.addEventListener('click', () => {
          const video = document.createElement('video');
          video.controls = true;
          video.preload = 'metadata';
          video.style.width = '100%';
          const source = document.createElement('source');
          source.src = item.publicUrl || item.src || '';
          source.type = 'video/mp4';
          video.appendChild(source);
          poster.replaceWith(video);
          video.focus();
        });
        mediaWrap.appendChild(poster);
      } else {
        const video = document.createElement('video');
        video.controls = true;
        video.preload = 'metadata';
        video.style.width = '100%';
        const source = document.createElement('source');
        source.src = item.publicUrl || item.src || '';
        source.type = 'video/mp4';
        video.appendChild(source);
        mediaWrap.appendChild(video);
      }
    }

    article.appendChild(mediaWrap);

    const content = document.createElement('div');
    content.className = 'media-content';

    const h3 = document.createElement('h3');
    h3.textContent = item.title || '';
    content.appendChild(h3);

    const p = document.createElement('p');
    p.textContent = item.description || '';
    content.appendChild(p);

    if (item.publicUrl || item.src) {
      const btn = document.createElement('button');
      btn.className = 'btn';
      btn.type = 'button';
      btn.textContent = 'Ver';
      btn.addEventListener('click', () => {
        const url = item.publicUrl || item.src;
        try {
          window.open(url, '_blank', 'noopener,noreferrer');
        } catch (e) {
          window.location.href = url;
        }
      });
      content.appendChild(btn);
    }

    article.appendChild(content);
    fragment.appendChild(article);
  });

  galleryRoot.appendChild(fragment);
}

async function loadDemoItems() {
  if (demoLoaded) return;

  try {
    const resp = await fetch('media.json', { cache: 'no-store' });

    if (!resp.ok) {
      throw new Error(`media.json fetch failed: ${resp.status}`);
    }

    const list = await resp.json();
    demoItems = Array.isArray(list) ? list : [];
    demoLoaded = true;
  } catch (err) {
    demoItems = [];
    demoLoaded = true;
    throw err;
  }
}

function demoRenderPage() {
  if (!demoItems) return;

  const filtered = demoItems.filter(i => {
    if (currentFilter === 'all') return true;
    return i.type === currentFilter;
  });

  clearGallery();
  renderItems(filtered);

  if (loadMoreBtn) loadMoreBtn.style.display = 'none';
}

async function firestoreLoadMore() {
  if (loading) return;

  loading = true;
  if (loadMoreBtn) loadMoreBtn.textContent = 'Cargando...';

  try {
    const firestore = fbFirestoreBinding;
    const coll = collection(firestore, 'media');

    let q;

    if (lastFirestoreDoc) {
      q = query(coll, orderBy('createdAt', 'desc'), startAfter(lastFirestoreDoc), limit(GALLERY_PAGE_SIZE));
    } else {
      q = query(coll, orderBy('createdAt', 'desc'), limit(GALLERY_PAGE_SIZE));
    }

    const snap = await getDocs(q);

    if (snap.empty) {
      if (loadMoreBtn) loadMoreBtn.style.display = 'none';
      return;
    }

    const items = [];

    snap.forEach(docSnap => {
      const data = docSnap.data();
      const item = {
        id: docSnap.id,
        title: data.title || '',
        description: data.description || '',
        type: data.type || '',
        publicUrl: data.publicUrl || null,
        thumbnailUrl: data.thumbnailUrl || null,
        src: data.src || null
      };
      items.push(item);
    });

    const filtered = items.filter(i => {
      if (currentFilter === 'all') return true;
      return i.type === currentFilter;
    });

    if (filtered.length > 0) {
      renderItems(filtered);
    }

    lastFirestoreDoc = snap.docs[snap.docs.length - 1];

    if (snap.docs.length < GALLERY_PAGE_SIZE && loadMoreBtn) {
      loadMoreBtn.style.display = 'none';
    } else if (loadMoreBtn) {
      loadMoreBtn.style.display = '';
    }
  } catch (err) {
    showError('Error cargando galería: ' + (err.message || err));
    if (loadMoreBtn) loadMoreBtn.style.display = 'none';
  } finally {
    loading = false;
    if (loadMoreBtn) loadMoreBtn.textContent = 'Cargar más';
  }
}

async function resetAndLoad() {
  clearGallery();
  lastFirestoreDoc = null;

  if (!isFirebaseReady()) {
    try {
      await loadDemoItems();
      demoRenderPage();
    } catch (err) {
      showError('Error cargando modo demo: ' + (err.message || err));
    }
    return;
  }

  await firestoreLoadMore();
}

if (filterSelect) {
  filterSelect.addEventListener('change', () => {
    currentFilter = filterSelect.value || 'all';
    resetAndLoad();
  });
}

if (loadMoreBtn) {
  loadMoreBtn.addEventListener('click', () => {
    if (!isFirebaseReady()) {
      loadMoreBtn.style.display = 'none';
      return;
    }

    firestoreLoadMore();
  });
}

(async function initGalleryModule() {
  try {
    const ready = await waitForFirebase(8000);

    if (!ready) {
      try {
        await loadDemoItems();
        demoRenderPage();
      } catch (err) {
        showError('No se pudo cargar la galería de demo: ' + (err.message || err));
      }
      return;
    }

    await firestoreLoadMore();
  } catch (err) {
    showError('Error inicializando galería: ' + (err.message || err));
  }
})();
