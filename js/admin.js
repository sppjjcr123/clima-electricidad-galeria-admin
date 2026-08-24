import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/9.23.0/firebase-auth.js';

import {
  doc,
  getDoc,
  deleteDoc,
  updateDoc,
  collection,
  addDoc,
  serverTimestamp,
  query,
  orderBy,
  limit,
  getDocs,
  startAfter
} from 'https://www.gstatic.com/firebasejs/9.23.0/firebase-firestore.js';

import {
  ref as storageRef,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject
} from 'https://www.gstatic.com/firebasejs/9.23.0/firebase-storage.js';

import {
  firebaseAvailable as firebaseAvailableBinding,
  auth as fbAuthBinding,
  firestore as fbFirestoreBinding,
  storage as fbStorageBinding
} from './firebase-loader.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
const PAGE_SIZE = 12;

const loginForm = document.getElementById('loginForm');
const emailInput = document.getElementById('email');
const passwordInput = document.getElementById('password');
const logoutBtn = document.getElementById('logoutBtn');
const authMessage = document.getElementById('authMessage');

const adminControls = document.getElementById('adminControls');
const uploadForm = document.getElementById('uploadForm');
const mediaFile = document.getElementById('mediaFile');
const titleInput = document.getElementById('title');
const descriptionInput = document.getElementById('description');
const tagsInput = document.getElementById('tags');
const thumbnailInput = document.getElementById('thumbnail');
const uploadProgress = document.getElementById('uploadProgress');
const uploadedList = document.getElementById('uploadedList');

let lastFirestoreDoc = null;
let loadingMore = false;
let hasMore = true;

/* Helpers for firebase loader state */
function isFirebaseReady() {
  return Boolean(
    firebaseAvailableBinding &&
    fbAuthBinding &&
    fbFirestoreBinding &&
    fbStorageBinding
  );
}

async function waitForFirebase(timeout = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (isFirebaseReady()) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return isFirebaseReady();
}

/* UI helpers */
function showMessage(element, text, isError = false) {
  if (!element) return;
  element.textContent = text;
  element.style.color = isError ? '#8b1e1e' : '';
}

function showTempMessage(element, text, isError = false, ms = 4000) {
  if (!element) return;
  const prevColor = element.style.color;
  element.textContent = text;
  element.style.color = isError ? '#8b1e1e' : '';
  setTimeout(() => {
    element.textContent = '';
    element.style.color = prevColor;
  }, ms);
}

function sanitizeTags(rawTags) {
  if (!rawTags) return [];
  return rawTags
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function safeFileName(name) {
  return name.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9._-]/g, '');
}

function isValidStoragePath(path) {
  return typeof path === 'string' && path.startsWith('media/') && !path.includes('..');
}

/* Modal utilities (create dynamic modals using css classes) */
function createEditModal(initial = { title: '', description: '', tags: [] }) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    const panel = document.createElement('div');
    panel.className = 'modal-panel';
    // Build DOM without using unsanitized string interpolation for user content
    const titleLabel = document.createElement('label');
    titleLabel.textContent = 'Título';
    titleLabel.style.display = 'block';
    titleLabel.style.fontWeight = '700';
    titleLabel.style.marginBottom = '6px';

    const titleInputEl = document.createElement('input');
    titleInputEl.id = '__edit_title';
    titleInputEl.className = 'modal-input';
    titleInputEl.value = initial.title || '';

    const descLabel = document.createElement('label');
    descLabel.textContent = 'Descripción';
    descLabel.style.display = 'block';
    descLabel.style.fontWeight = '700';
    descLabel.style.marginBottom = '6px';

    const descInputEl = document.createElement('textarea');
    descInputEl.id = '__edit_description';
    descInputEl.className = 'modal-textarea';
    descInputEl.rows = 4;
    descInputEl.value = initial.description || '';

    const tagsLabel = document.createElement('label');
    tagsLabel.textContent = 'Tags (separados por comas)';
    tagsLabel.style.display = 'block';
    tagsLabel.style.fontWeight = '700';
    tagsLabel.style.marginBottom = '6px';

    const tagsInputEl = document.createElement('input');
    tagsInputEl.id = '__edit_tags';
    tagsInputEl.className = 'modal-input';
    tagsInputEl.value = Array.isArray(initial.tags) ? initial.tags.join(',') : (initial.tags || '');

    const actionsWrap = document.createElement('div');
    actionsWrap.className = 'modal-actions';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'modal-btn modal-btn--cancel';
    cancelBtn.textContent = 'Cancelar';

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'modal-btn modal-btn--primary';
    saveBtn.textContent = 'Guardar';

    actionsWrap.appendChild(cancelBtn);
    actionsWrap.appendChild(saveBtn);

    const heading = document.createElement('h2');
    heading.textContent = 'Editar medio';

    panel.appendChild(heading);
    panel.appendChild(titleLabel);
    panel.appendChild(titleInputEl);
    panel.appendChild(descLabel);
    panel.appendChild(descInputEl);
    panel.appendChild(tagsLabel);
    panel.appendChild(tagsInputEl);
    panel.appendChild(actionsWrap);

    overlay.appendChild(panel);
    document.body.appendChild(overlay);

    function cleanup() {
      overlay.remove();
    }

    cancelBtn.addEventListener('click', () => {
      cleanup();
      resolve(null);
    });

    saveBtn.addEventListener('click', () => {
      const result = {
        title: titleInputEl.value.trim(),
        description: descInputEl.value.trim(),
        tags: sanitizeTags(tagsInputEl.value || '')
      };
      cleanup();
      resolve(result);
    });
  });
}

function createConfirmModal(message = '¿Confirmar?') {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    const panel = document.createElement('div');
    panel.className = 'modal-panel';

    const messageP = document.createElement('p');
    messageP.textContent = String(message);
    messageP.style.marginBottom = '14px';

    const actionsWrap = document.createElement('div');
    actionsWrap.className = 'modal-actions';

    const noBtn = document.createElement('button');
    noBtn.type = 'button';
    noBtn.className = 'modal-btn modal-btn--cancel';
    noBtn.textContent = 'No';

    const yesBtn = document.createElement('button');
    yesBtn.type = 'button';
    yesBtn.className = 'modal-btn modal-btn--danger';
    yesBtn.textContent = 'Si, eliminar';

    actionsWrap.appendChild(noBtn);
    actionsWrap.appendChild(yesBtn);

    panel.appendChild(messageP);
    panel.appendChild(actionsWrap);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);

    function cleanup() {
      overlay.remove();
    }

    noBtn.addEventListener('click', () => {
      cleanup();
      resolve(false);
    });

    yesBtn.addEventListener('click', () => {
      cleanup();
      resolve(true);
    });
  });
}

/* Deletion helper: attempt deleteObject; if not-found continue; on other errors rethrow */
async function tryDeleteStorageObject(storage, storagePath) {
  if (!isValidStoragePath(storagePath)) {
    console.warn('Invalid storagePath, skipping deleteObject:', storagePath);
    return;
  }
  const fileRef = storageRef(storage, storagePath);
  try {
    await deleteObject(fileRef);
  } catch (err) {
    const code = err && err.code ? err.code : '';
    const message = err && err.message ? err.message : '';
    if (code === 'storage/object-not-found' || /not-found/i.test(message)) {
      console.warn('Storage object not found, continuing:', storagePath);
      return;
    }
    throw err;
  }
}

/* UI: create Load More control under uploadedList */
let loadMoreBtn = null;
function ensureLoadMoreButton() {
  if (loadMoreBtn) return loadMoreBtn;
  const wrapper = document.createElement('div');
  wrapper.style.textAlign = 'center';
  wrapper.style.marginTop = '12px';
  loadMoreBtn = document.createElement('button');
  loadMoreBtn.className = 'btn';
  loadMoreBtn.type = 'button';
  loadMoreBtn.textContent = 'Cargar más';
  loadMoreBtn.style.display = 'none';
  loadMoreBtn.addEventListener('click', () => {
    loadMoreItems();
  });
  wrapper.appendChild(loadMoreBtn);
  if (uploadedList && uploadedList.parentNode) {
    uploadedList.parentNode.insertBefore(wrapper, uploadedList.nextSibling);
  } else {
    document.body.appendChild(wrapper);
  }
  return loadMoreBtn;
}

/* Disable/enable helper (uses disabled attribute and relies on CSS) */
function setButtonDisabled(btn, disabled, text) {
  if (!btn) return;
  if (typeof text === 'string' && disabled) {
    btn._origText = btn.textContent;
    btn.textContent = text;
  }
  btn.disabled = !!disabled;
  if (!disabled && btn._origText) {
    btn.textContent = btn._origText;
    delete btn._origText;
  }
}

/* Main initialization and event wiring */
(async function initAdmin() {
  const ready = await waitForFirebase();

  if (!ready) {
    if (loginForm) loginForm.style.display = 'none';
    if (adminControls) adminControls.style.display = 'none';
    showMessage(authMessage, 'Firebase no configurado. Modo demo activo.');
    return;
  }

  const auth = fbAuthBinding;
  const firestore = fbFirestoreBinding;
  const storage = fbStorageBinding;

  if (!auth || !firestore || !storage) {
    if (loginForm) loginForm.style.display = 'none';
    if (adminControls) adminControls.style.display = 'none';
    showMessage(authMessage, 'Firebase no configurado. Modo demo activo.');
    return;
  }

  /* Login form */
  if (loginForm) {
    loginForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const email = (emailInput.value || '').trim();
      const password = passwordInput.value || '';
      if (!email || !password) {
        showMessage(authMessage, 'Ingrese email y contraseña.', true);
        return;
      }
      try {
        await signInWithEmailAndPassword(auth, email, password);
        showMessage(authMessage, 'Autenticando...');
      } catch (err) {
        showMessage(authMessage, `Error de autenticación: ${err.message || err}`, true);
      }
    });
  }

  /* Logout */
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      try {
        await signOut(auth);
      } catch (err) {
        showMessage(authMessage, `Error cerrando sesión: ${err.message || err}`, true);
      }
    });
  }

  /* Auth state */
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      if (loginForm) loginForm.style.display = '';
      if (adminControls) adminControls.style.display = 'none';
      if (logoutBtn) logoutBtn.style.display = 'none';
      showMessage(authMessage, 'No autenticado.');
      return;
    }

    try {
      const adminRef = doc(firestore, 'admins', user.uid);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists() || adminSnap.data().isAdmin !== true) {
        try { await signOut(auth); } catch (_) {}
        if (loginForm) loginForm.style.display = '';
        if (adminControls) adminControls.style.display = 'none';
        if (logoutBtn) logoutBtn.style.display = 'none';
        showMessage(authMessage, 'Usuario no autorizado como administrador.', true);
        return;
      }

      if (loginForm) loginForm.style.display = 'none';
      if (adminControls) adminControls.style.display = '';
      if (logoutBtn) logoutBtn.style.display = 'inline-block';
      showMessage(authMessage, `Bienvenido ${user.email || ''}`);
      // initial load (reset)
      await loadUploadedItems(true);
    } catch (err) {
      showMessage(authMessage, `Error verificando permisos: ${err.message || err}`, true);
      try { await signOut(auth); } catch (_) {}
      if (loginForm) loginForm.style.display = '';
      if (adminControls) adminControls.style.display = 'none';
      if (logoutBtn) logoutBtn.style.display = 'none';
    }
  });

  /* Upload form */
  if (uploadForm) {
    uploadForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const file = mediaFile.files && mediaFile.files[0];
      if (!file) {
        showMessage(uploadProgress, 'Selecciona un archivo.', true);
        return;
      }
      const isImage = file.type.startsWith('image/');
      const isVideo = file.type.startsWith('video/');
      if (!isImage && !isVideo) {
        showMessage(uploadProgress, 'Tipo no soportado. Usa imagen o video.', true);
        return;
      }
      if (isImage && file.size > MAX_IMAGE_BYTES) {
        showMessage(uploadProgress, 'La imagen supera el límite de 5 MB.', true);
        return;
      }
      if (isVideo && file.size > MAX_VIDEO_BYTES) {
        showMessage(uploadProgress, 'El video supera el límite de 25 MB.', true);
        return;
      }
      const title = (titleInput.value || '').trim();
      const description = (descriptionInput.value || '').trim();
      const tags = sanitizeTags(tagsInput.value || '');
      if (!title) {
        showMessage(uploadProgress, 'Proporciona un título.', true);
        return;
      }
      const currentUser = auth.currentUser;
      if (!currentUser) {
        showMessage(uploadProgress, 'Usuario no autenticado.', true);
        return;
      }

      try {
        const safeName = safeFileName(file.name);
        const filePath = `media/${Date.now()}_${safeName}`;
        const fileRef = storageRef(storage, filePath);
        const uploadTask = uploadBytesResumable(fileRef, file);

        showMessage(uploadProgress, 'Subida iniciada...');

        await new Promise((resolve, reject) => {
          uploadTask.on(
            'state_changed',
            (snapshot) => {
              const percent = Math.round(
                (snapshot.bytesTransferred / snapshot.totalBytes) * 100
              );
              showMessage(uploadProgress, `Subiendo: ${percent}%`);
            },
            (error) => reject(error),
            () => resolve()
          );
        });

        const publicUrl = await getDownloadURL(uploadTask.snapshot.ref);

        let thumbnailUrl = null;
        if (thumbnailInput.files && thumbnailInput.files[0]) {
          const thumbnailFile = thumbnailInput.files[0];
          if (!thumbnailFile.type.startsWith('image/')) {
            showMessage(uploadProgress, 'El thumbnail debe ser una imagen.', true);
            return;
          }
          if (thumbnailFile.size > MAX_IMAGE_BYTES) {
            showMessage(uploadProgress, 'El thumbnail supera el límite de 5 MB.', true);
            return;
          }
          const safeThumbName = safeFileName(thumbnailFile.name);
          const thumbnailPath = `media/thumbnails/${Date.now()}_${safeThumbName}`;
          const thumbnailRef = storageRef(storage, thumbnailPath);
          const thumbnailTask = uploadBytesResumable(thumbnailRef, thumbnailFile);
          await new Promise((resolve, reject) => {
            thumbnailTask.on('state_changed', () => {}, (error) => reject(error), () => resolve());
          });
          thumbnailUrl = await getDownloadURL(thumbnailTask.snapshot.ref);
        }

        const mediaData = {
          title,
          description,
          tags,
          type: isImage ? 'image' : 'video',
          storagePath: filePath,
          publicUrl,
          thumbnailUrl: thumbnailUrl || null,
          uploadedBy: {
            uid: currentUser.uid,
            email: currentUser.email || null
          },
          createdAt: serverTimestamp()
        };

        await addDoc(collection(firestore, 'media'), mediaData);

        showMessage(uploadProgress, 'Subida completa. Metadatos guardados.');
        uploadForm.reset();
        // reload from start
        await loadUploadedItems(true);
      } catch (err) {
        console.error(err);
        showMessage(uploadProgress, `Error en la subida: ${err.message || err}`, true);
      }
    });
  }

  /* Load items with pagination */
  async function loadUploadedItems(reset = false) {
    if (!firestore || !uploadedList) return;
    if (reset) {
      lastFirestoreDoc = null;
      hasMore = true;
      uploadedList.innerHTML = '';
    }
    if (!hasMore) return;

    // Show loader state
    ensureLoadMoreButton();
    setButtonDisabled(loadMoreBtn, true, 'Cargando...');

    try {
      const collRef = collection(firestore, 'media');
      let q;
      if (lastFirestoreDoc) {
        q = query(collRef, orderBy('createdAt', 'desc'), startAfter(lastFirestoreDoc), limit(PAGE_SIZE));
      } else {
        q = query(collRef, orderBy('createdAt', 'desc'), limit(PAGE_SIZE));
      }
      const snap = await getDocs(q);

      if (snap.empty) {
        if (!lastFirestoreDoc) {
          uploadedList.textContent = 'No hay elementos subidos.';
        }
        hasMore = false;
        setButtonDisabled(loadMoreBtn, false);
        loadMoreBtn.style.display = 'none';
        return;
      }

      const fragment = document.createDocumentFragment();
      snap.forEach((docSnap) => {
        const data = docSnap.data();
        const card = document.createElement('div');
        card.className = 'media-item';

        const content = document.createElement('div');
        content.className = 'media-content';

        const titleElement = document.createElement('h4');
        titleElement.textContent = data.title || 'Sin título';

        const descriptionElement = document.createElement('p');
        descriptionElement.textContent = data.description || '';

        const actions = document.createElement('div');
        actions.style.display = 'flex';
        actions.style.gap = '8px';
        actions.style.alignItems = 'center';
        actions.style.flexWrap = 'wrap';

        // Open link button
        if (data.publicUrl) {
          const openBtn = document.createElement('button');
          openBtn.type = 'button';
          openBtn.className = 'btn btn--primary';
          openBtn.textContent = 'Abrir archivo';
          openBtn.addEventListener('click', () => {
            try {
              window.open(data.publicUrl, '_blank', 'noopener,noreferrer');
            } catch (e) {
              window.location.href = data.publicUrl;
            }
          });
          actions.appendChild(openBtn);
        }

        // Edit button
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn btn--primary';
        editBtn.textContent = 'Editar';
        editBtn.addEventListener('click', async () => {
          setButtonDisabled(editBtn, true, 'Guardando...');
          try {
            const result = await createEditModal({ title: data.title, description: data.description, tags: data.tags });
            if (!result) {
              // cancelled
              setButtonDisabled(editBtn, false);
              return;
            }
            // Basic validation
            if (!result.title) {
              showTempMessage(uploadProgress, 'El título no puede quedar vacío.', true);
              setButtonDisabled(editBtn, false);
              return;
            }
            await updateDoc(doc(firestore, 'media', docSnap.id), {
              title: result.title,
              description: result.description,
              tags: result.tags
            });
            showTempMessage(uploadProgress, 'Cambios guardados correctamente.', false);
            // reload list from start
            await loadUploadedItems(true);
          } catch (err) {
            console.error(err);
            showTempMessage(uploadProgress, `Error guardando cambios: ${err.message || err}`, true);
            setButtonDisabled(editBtn, false);
          }
        });
        actions.appendChild(editBtn);

        // Delete button
        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'btn btn--danger';
        deleteBtn.textContent = 'Eliminar';
        deleteBtn.addEventListener('click', async () => {
          setButtonDisabled(deleteBtn, true, 'Eliminando...');
          try {
            const confirmed = await createConfirmModal(`¿Deseas eliminar "${data.title}"?`);
            if (!confirmed) {
              setButtonDisabled(deleteBtn, false);
              return;
            }
            // Attempt to delete storage object if present; tolerate not-found
            if (data.storagePath && isValidStoragePath(data.storagePath)) {
              try {
                await tryDeleteStorageObject(storage, data.storagePath);
              } catch (err) {
                console.error('Error deleting storage object:', err);
                showTempMessage(uploadProgress, `Error eliminando archivo en Storage: ${err.message || err}`, true);
                setButtonDisabled(deleteBtn, false);
                return;
              }
            }
            // Delete Firestore document
            await deleteDoc(doc(firestore, 'media', docSnap.id));
            showTempMessage(uploadProgress, 'Elemento eliminado correctamente.', false);
            // reload from start to reflect removal
            await loadUploadedItems(true);
          } catch (err) {
            console.error(err);
            showTempMessage(uploadProgress, `Error eliminando archivo: ${err.message || err}`, true);
            setButtonDisabled(deleteBtn, false);
          }
        });
        actions.appendChild(deleteBtn);

        const typeBadge = document.createElement('span');
        typeBadge.textContent = data.type ? data.type.toUpperCase() : 'MEDIA';
        typeBadge.className = 'badge';
        actions.appendChild(typeBadge);

        content.appendChild(titleElement);
        content.appendChild(descriptionElement);
        content.appendChild(actions);

        card.appendChild(content);
        fragment.appendChild(card);
      });

      uploadedList.appendChild(fragment);

      // cursor for pagination
      lastFirestoreDoc = snap.docs[snap.docs.length - 1];
      hasMore = snap.docs.length === PAGE_SIZE;
      ensureLoadMoreButton();
      if (hasMore) {
        loadMoreBtn.style.display = '';
        setButtonDisabled(loadMoreBtn, false);
      } else {
        loadMoreBtn.style.display = 'none';
      }
    } catch (err) {
      console.error(err);
      uploadedList.textContent = `Error cargando items: ${err.message || err}`;
      ensureLoadMoreButton();
      loadMoreBtn.style.display = 'none';
    }
  }

  async function loadMoreItems() {
    if (loadingMore || !hasMore) return;
    loadingMore = true;
    setButtonDisabled(loadMoreBtn, true, 'Cargando...');
    try {
      await loadUploadedItems(false);
    } finally {
      loadingMore = false;
      if (loadMoreBtn && hasMore) setButtonDisabled(loadMoreBtn, false);
    }
  }

  // ensure load more exists on start
  ensureLoadMoreButton();

  // Initial load (if user already authenticated, auth state handler triggers loadUploadedItems)
  // But call once more just in case
  await loadUploadedItems(true);
})();