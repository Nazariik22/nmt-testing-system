
const CLOUDINARY_CLOUD_NAME = "daxfc1yn";
const CLOUDINARY_UPLOAD_PRESET = "nmt_test_images";

export async function uploadQuestionImage(file) {
    if (!file) {
        throw new Error("Файл не вибрано.");
    }

    const allowedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp"
    ];

    if (!allowedTypes.includes(file.type)) {
        throw new Error("Дозволені лише JPG, PNG та WEBP.");
    }

    const maxSize = 5 * 1024 * 1024;

    if (file.size > maxSize) {
        throw new Error("Розмір зображення не повинен перевищувати 5 МБ.");
    }

    if (
        CLOUDINARY_CLOUD_NAME === "daxfc1yn" ||
        !CLOUDINARY_CLOUD_NAME
    ) {
        throw new Error("Спочатку налаштуйте Cloudinary Cloud Name.");
    }

    const formData = new FormData();

    formData.append("file", file);
    formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);
   

    const url =
        `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`;

    const response = await fetch(url, {
        method: "POST",
        body: formData
    });

    const result = await response.json();

    if (!response.ok) {
        throw new Error(
            result.error?.message || "Не вдалося завантажити зображення."
        );
    }

    return {
        url: result.secure_url,
        publicId: result.public_id,
        width: result.width,
        height: result.height,
        format: result.format,
        bytes: result.bytes
    };
}
