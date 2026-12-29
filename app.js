
const SUPABASE_URL = "https://zrdsmibvmtutolgqaivt.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_cOFFHNwHKf5grw32Jm2fXA_MGnHdRf3";
const BUCKET = "galeri-foto";

const { createClient } = supabase;
const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Elemen HTML
const loginView = document.querySelector("#loginView");
const galleryView = document.querySelector("#galleryView");
const loginForm = document.querySelector("#loginForm");
const loginMessage = document.querySelector("#loginMessage");
const uploadForm = document.querySelector("#uploadForm");
const uploadMessage = document.querySelector("#uploadMessage");
const gallery = document.querySelector("#gallery");
const galleryMessage = document.querySelector("#galleryMessage");
const welcome = document.querySelector("#welcome");
const photoCount = document.querySelector("#photoCount");
const logoutBtn = document.querySelector("#logoutBtn");

// Pengaman render agar tidak terjadi duplikasi
let renderVersion = 0;
let currentRole = null;
let currentUserId = null;
let modalInitialized = false;

// Lightbox
let photoModal;
let modalImage;
let modalCaption;
let modalDate;
let downloadPhoto;
let closeModal;
let activePhotoUrl = "";
let activePhotoName = "foto-galeri.jpg";

function message(el, text, success = false) {
    if (!el) return;

    el.textContent = text;
    el.style.color = success ? "#286044" : "#a13f35";
}

// ===============================
// LOGIN DAN SESSION
// ===============================

async function showSession(session) {
    if (!session) {
        currentUserId = null;
        currentRole = null;
        renderVersion++;

        loginView.hidden = false;
        galleryView.hidden = true;
        gallery.innerHTML = "";
        photoCount.textContent = "0 foto";

        closePhotoModal();
        return;
    }

    const userId = session.user.id;

    const { data: profile, error } = await db
        .from("profiles")
        .select("display_name, role")
        .eq("id", userId)
        .single();

    if (error || !profile) {
        await db.auth.signOut();
        message(
            loginMessage,
            "Akun belum diberi profil/akses galeri oleh admin."
        );
        loginView.hidden = false;
        galleryView.hidden = true;
        return;
    }

    currentUserId = userId;
    currentRole = profile.role;

    loginView.hidden = true;
    galleryView.hidden = false;

    welcome.textContent =
        `Halo, ${profile.display_name || session.user.email} · ` +
        `${profile.role === "admin" ? "Admin" : "User"}`;

    await loadPhotos(profile.role);
}

loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    message(loginMessage, "Memeriksa akun…", true);

    const { data, error } = await db.auth.signInWithPassword({
        email: document.querySelector("#email").value.trim(),
        password: document.querySelector("#password").value
    });

    if (error) {
        return message(
            loginMessage,
            "Login gagal. Periksa email dan kata sandi."
        );
    }

    message(loginMessage, "");
    await showSession(data.session);
});

logoutBtn.addEventListener("click", async () => {
    await db.auth.signOut();
    gallery.innerHTML = "";
    await showSession(null);
});


// TUMBNAIL FOTO

const thumbnailEditor = document.querySelector("#thumbnailEditor");
const cropArea = document.querySelector("#cropArea");
const cropImage = document.querySelector("#cropImage");
const cropZoom = document.querySelector("#cropZoom");
const cropReset = document.querySelector("#cropReset");
const photoFileInput = document.querySelector("#photoFile");

let cropScale = 1;
let cropX = 0;
let cropY = 0;
let cropDragging = false;
let cropStartX = 0;
let cropStartY = 0;
let cropOriginalX = 0;
let cropOriginalY = 0;
let selectedPhoto = null;

photoFileInput.addEventListener("change", () => {
  selectedPhoto = photoFileInput.files[0];

  if (!selectedPhoto) {
    thumbnailEditor.hidden = true;
    return;
  }

  const reader = new FileReader();

  reader.onload = () => {
    cropImage.src = reader.result;

    cropImage.onload = () => {
      cropScale = 1;
      cropX = 0;
      cropY = 0;
      cropZoom.value = 1;

      thumbnailEditor.hidden = false;
      updateCropImage();
    };
  };

  reader.readAsDataURL(selectedPhoto);
});

function updateCropImage() {
  const areaWidth = cropArea.clientWidth;
  const areaHeight = cropArea.clientHeight;

  const imageWidth = cropImage.naturalWidth;
  const imageHeight = cropImage.naturalHeight;

  const baseScale = Math.max(
    areaWidth / imageWidth,
    areaHeight / imageHeight
  );

  const finalScale = baseScale * cropScale;

  const width = imageWidth * finalScale;
  const height = imageHeight * finalScale;

  cropImage.style.width = width + "px";
  cropImage.style.height = height + "px";

  cropX = Math.min(0, Math.max(areaWidth - width, cropX));
  cropY = Math.min(0, Math.max(areaHeight - height, cropY));

  cropImage.style.left = (areaWidth - width) / 2 + cropX + "px";
  cropImage.style.top = (areaHeight - height) / 2 + cropY + "px";
}

cropZoom.addEventListener("input", () => {
  cropScale = Number(cropZoom.value);
  updateCropImage();
});

cropReset.addEventListener("click", () => {
  cropScale = 1;
  cropX = 0;
  cropY = 0;
  cropZoom.value = 1;
  updateCropImage();
});

cropArea.addEventListener("pointerdown", (e) => {
  cropDragging = true;

  cropStartX = e.clientX;
  cropStartY = e.clientY;

  cropOriginalX = cropX;
  cropOriginalY = cropY;

  cropArea.setPointerCapture(e.pointerId);
});

cropArea.addEventListener("pointermove", (e) => {
  if (!cropDragging) return;

  cropX = cropOriginalX + e.clientX - cropStartX;
  cropY = cropOriginalY + e.clientY - cropStartY;

  updateCropImage();
});

cropArea.addEventListener("pointerup", () => {
  cropDragging = false;
});

cropArea.addEventListener("pointercancel", () => {
  cropDragging = false;
});

window.addEventListener("resize", () => {
  if (!thumbnailEditor.hidden) updateCropImage();
});

// ===============================
// UPLOAD FOTO
// ===============================

uploadForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const file = document.querySelector("#photoFile").files[0];
    const caption = document.querySelector("#photoCaption").value.trim();

    if (!file) {
        return message(uploadMessage, "Pilih foto terlebih dahulu.");
    }

    if (!file.type.startsWith("image/")) {
        return message(uploadMessage, "File harus berupa gambar.");
    }

    if (file.size > 15 * 1024 * 1024) {
        return message(uploadMessage, "Ukuran maksimal foto 15 MB.");
    }

    message(uploadMessage, "Mengunggah foto…", true);

    const { data: auth } = await db.auth.getUser();

    if (!auth.user) {
        return message(
            uploadMessage,
            "Sesi login berakhir. Silakan login kembali."
        );
    }

    const path =
        `${auth.user.id}/${crypto.randomUUID()}-` +
        file.name.replace(/[^a-zA-Z0-9._-]/g, "_");

    const { error: storageError } = await db.storage
        .from(BUCKET)
        .upload(path, file, {
            contentType: file.type,
            upsert: false
        });

    if (storageError) {
        return message(
            uploadMessage,
            "Upload gagal: " + storageError.message
        );
    }

    const { error: rowError } = await db.from("photos").insert({
        user_id: auth.user.id,
        storage_path: path,
        caption: caption || file.name
    });

    if (rowError) {
        await db.storage.from(BUCKET).remove([path]);

        return message(
            uploadMessage,
            "Foto gagal disimpan: " + rowError.message
        );
    }

    uploadForm.reset();

    message(
        uploadMessage,
        "Foto berhasil ditambahkan ke galeri.",
        true
    );

    await loadPhotos(currentRole);
});

// ===============================
// LOAD DAN RENDER GALERI
// ===============================

async function loadPhotos(role) {
    // Setiap pemanggilan mendapat nomor proses baru.
    const myVersion = ++renderVersion;

    // Bersihkan galeri setiap kali memuat.
    gallery.innerHTML = "";
    message(galleryMessage, "Memuat foto…", true);

    const { data: photos, error } = await db
        .from("photos")
        .select("*")
        .order("created_at", { ascending: false });

    // Jika ada proses load baru, abaikan proses lama.
    if (myVersion !== renderVersion) return;

    if (error) {
        return message(
            galleryMessage,
            "Gagal memuat foto: " + error.message
        );
    }

    // Hilangkan record duplikat berdasarkan ID dan storage_path.
    const uniquePhotos = [];
    const seen = new Set();

    for (const photo of photos || []) {
        const key = photo.storage_path || photo.id;

        if (seen.has(key)) continue;

        seen.add(key);
        uniquePhotos.push(photo);
    }

    photoCount.textContent = `${uniquePhotos.length} foto`;

    message(galleryMessage, "");

    if (!uniquePhotos.length) {
        gallery.innerHTML =
            '<div class="empty">Belum ada foto di galeri.' +
            '<br>Jadilah yang pertama membagikan kenangan.</div>';
        return;
    }

    // Ambil URL semua foto secara bersamaan.
    const results = await Promise.all(
        uniquePhotos.map(async (photo) => {
            const { data, error } = await db.storage
                .from(BUCKET)
                .createSignedUrl(photo.storage_path, 3600);

            if (error || !data) return null;

            return {
                photo,
                url: data.signedUrl
            };
        })
    );

    // Jangan render hasil proses lama.
    if (myVersion !== renderVersion) return;

    // Render kartu foto.
    for (const result of results) {
        if (!result) continue;

        const { photo, url } = result;

        const card = document.createElement("article");
        card.className = "photo-card";

        const img = document.createElement("img");
        img.src = url;
        img.alt = photo.caption || "Foto galeri";
        img.loading = "lazy";

        img.addEventListener("click", () => {
            openPhotoModal(url, photo);
        });

        const info = document.createElement("div");
        info.className = "photo-info";

        const caption = document.createElement("p");
        caption.className = "photo-caption";
        caption.textContent =
            photo.caption || "Foto tanpa keterangan";

        const date = document.createElement("p");
        date.className = "photo-meta";
        date.textContent =
            new Date(photo.created_at).toLocaleString("id-ID");

        info.append(caption, date);

        // Hapus foto hanya untuk Admin.
        if (role === "admin") {
            const del = document.createElement("button");

            del.className = "delete-btn";
            del.textContent = "Hapus Foto";

            del.addEventListener("click", () => {
                deletePhoto(photo);
            });

            info.append(del);
        }

        card.append(img, info);
        gallery.append(card);
    }
}

// ===============================
// DELETE FOTO (ADMIN)
// ===============================

async function deletePhoto(photo) {
    if (currentRole !== "admin") {
        return message(
            galleryMessage,
            "Hanya Admin yang dapat menghapus foto."
        );
    }

    if (!confirm("Hapus foto ini secara permanen?")) {
        return;
    }

    const { error } = await db
        .from("photos")
        .delete()
        .eq("id", photo.id);

    if (error) {
        return message(
            galleryMessage,
            "Gagal menghapus data foto: " + error.message
        );
    }

    const { error: storageError } = await db.storage
        .from(BUCKET)
        .remove([photo.storage_path]);

    if (storageError) {
        message(
            galleryMessage,
            "Data foto sudah dihapus, tetapi file storage gagal dihapus: " +
            storageError.message
        );
    }

    await loadPhotos(currentRole);
}

// ===============================
// LIGHTBOX FOTO PENUH
// ===============================

function ensurePhotoModal() {
    if (modalInitialized) return;

    photoModal = document.querySelector("#photoModal");

    if (!photoModal) {
        photoModal = document.createElement("div");
        photoModal.id = "photoModal";

        photoModal.innerHTML = `
            <button id="closeModal" class="modal-close">
                &times;
            </button>

            <div class="modal-content">
                <img id="modalImage" src="" alt="Foto ukuran penuh">

                <div class="modal-details">
                    <div>
                        <h2 id="modalCaption"></h2>
                        <p id="modalDate"></p>
                    </div>

                    <button id="downloadPhoto" class="primary">
                        Download Foto
                    </button>
                </div>
            </div>
        `;

        document.body.appendChild(photoModal);
    }

    modalImage = photoModal.querySelector("#modalImage");
    modalCaption = photoModal.querySelector("#modalCaption");
    modalDate = photoModal.querySelector("#modalDate");
    downloadPhoto = photoModal.querySelector("#downloadPhoto");
    closeModal = photoModal.querySelector("#closeModal");

    Object.assign(photoModal.style, {
        position: "fixed",
        inset: "0",
        zIndex: "99999",
        background: "rgba(10,14,12,.95)",
        display: "none",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px"
    });

    Object.assign(modalImage.style, {
        width: "100%",
        height: "78vh",
        objectFit: "contain",
        background: "#101310",
        borderRadius: "12px"
    });

    Object.assign(closeModal.style, {
        position: "absolute",
        top: "18px",
        right: "22px",
        width: "46px",
        height: "46px",
        borderRadius: "50%",
        background: "#ffffff20",
        color: "white",
        fontSize: "30px",
        cursor: "pointer",
        zIndex: "1"
    });

    closeModal.addEventListener("click", closePhotoModal);

    photoModal.addEventListener("click", (e) => {
        if (e.target === photoModal) {
            closePhotoModal();
        }
    });

    downloadPhoto.addEventListener("click", downloadActivePhoto);

    modalInitialized = true;
}

function openPhotoModal(url, photo) {
    ensurePhotoModal();

    activePhotoUrl = url;

    const originalName =
        photo.storage_path?.split("/").pop() || "foto-galeri.jpg";

    const ext = originalName.includes(".")
        ? originalName.split(".").pop()
        : "jpg";

    const safeCaption = (photo.caption || "foto-galeri")
        .replace(/[\\/:*?"<>|]/g, "_")
        .replace(/\.[^.]+$/, "");

    activePhotoName = `${safeCaption || "foto-galeri"}.${ext}`;

    modalImage.src = url;
    modalCaption.textContent =
        photo.caption || "Foto tanpa keterangan";

    modalDate.textContent = photo.created_at
        ? new Date(photo.created_at).toLocaleString("id-ID")
        : "";

    photoModal.hidden = false;
    photoModal.style.display = "flex";

    document.body.style.overflow = "hidden";
}

function closePhotoModal() {
    if (!photoModal) return;

    photoModal.hidden = true;
    photoModal.style.display = "none";

    if (modalImage) {
        modalImage.src = "";
    }

    document.body.style.overflow = "";
}

// ===============================
// DOWNLOAD FOTO
// ===============================

async function downloadActivePhoto() {
    if (!activePhotoUrl || !downloadPhoto) return;

    downloadPhoto.disabled = true;

    const originalText = downloadPhoto.textContent;
    downloadPhoto.textContent = "Menyiapkan…";

    try {
        const response = await fetch(activePhotoUrl);

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const blob = await response.blob();
        const blobUrl = URL.createObjectURL(blob);

        const link = document.createElement("a");
        link.href = blobUrl;
        link.download = activePhotoName;

        document.body.appendChild(link);
        link.click();
        link.remove();

        setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);

    } catch (error) {
        console.error("Download foto gagal:", error);

        alert(
            "Download gagal. Coba klik kanan foto lalu pilih " +
            "'Simpan gambar sebagai'."
        );

    } finally {
        downloadPhoto.disabled = false;
        downloadPhoto.textContent =
            originalText || "Download Foto";
    }
}

document.addEventListener("keydown", (e) => {
    if (
        e.key === "Escape" &&
        photoModal &&
        !photoModal.hidden
    ) {
        closePhotoModal();
    }
});

// ===============================
// AUTH SESSION
// ===============================

db.auth.onAuthStateChange((_event, session) => {
    setTimeout(() => showSession(session), 0);
});

db.auth.getSession().then(({ data }) => {
    showSession(data.session);
});
