import { mkdir, readFile, rename, rm, rmdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { v4 as uuidv4 } from "uuid";

const DATA_URL_PATTERN = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/;
const IMAGE_ID_PATTERN = /^[0-9a-f-]{36}$/i;
const MAX_IMAGE_PIXELS = 40_000_000;

export function getCarImageStorageRoot() {
  return path.resolve(process.env.IMAGE_STORAGE_PATH || path.join(process.cwd(), "storage", "car-images"));
}

function getCarDirectory(carId, isTrash = false) {
  if (!IMAGE_ID_PATTERN.test(carId)) throw new Error("Identificador de anuncio no válido.");
  const root = getCarImageStorageRoot();
  return isTrash ? path.join(root, "trash", carId) : path.join(root, carId);
}

export async function storeCarImages(carId, dataUrls) {
  if (dataUrls.length === 0) return [];
  const directory = getCarDirectory(carId);
  await mkdir(directory, { recursive: true });
  const images = [];
  const createdFiles = [];

  try {
    for (const dataUrl of dataUrls) {
      const match = typeof dataUrl === "string" ? DATA_URL_PATTERN.exec(dataUrl) : null;
      if (!match) throw new Error("Una o más fotos no tienen un formato JPEG válido.");
      const imageId = uuidv4();
      const input = Buffer.from(match[1], "base64");
      const pipeline = sharp(input, { limitInputPixels: MAX_IMAGE_PIXELS }).rotate().resize({
        width: 2000,
        height: 2000,
        fit: "inside",
        withoutEnlargement: true,
      });
      const webp = await pipeline.clone().webp({ quality: 80, effort: 5 }).toBuffer();
      const avif = await pipeline.clone().avif({ quality: 55, effort: 5 }).toBuffer();
      const webpPath = path.join(directory, `${imageId}.webp`);
      const avifPath = path.join(directory, `${imageId}.avif`);
      createdFiles.push(webpPath, avifPath);
      const writes = await Promise.allSettled([
        writeFile(webpPath, webp, { flag: "wx" }),
        writeFile(avifPath, avif, { flag: "wx" }),
      ]);
      const failedWrite = writes.find((result) => result.status === "rejected");
      if (failedWrite) throw failedWrite.reason;
      images.push({ id: imageId, url: `/api/car-images/${carId}/${imageId}` });
    }
    return images;
  } catch (error) {
    await Promise.all(createdFiles.map((filePath) => rm(filePath, { force: true })));
    try {
      await rmdir(directory);
    } catch (cleanupError) {
      if (cleanupError.code !== "ENOENT" && cleanupError.code !== "ENOTEMPTY") throw cleanupError;
    }
    throw error;
  }
}

async function directoryExists(directory) {
  try {
    return (await stat(directory)).isDirectory();
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

export async function moveCarImagesToTrash(carId, hasImages) {
  const source = getCarDirectory(carId);
  const destination = getCarDirectory(carId, true);
  if (!(await directoryExists(source))) {
    if (await directoryExists(destination)) return false;
    if (hasImages) throw new Error(`No se encontró el almacenamiento de fotos del anuncio ${carId}.`);
    return false;
  }
  if (await directoryExists(destination)) {
    throw new Error(`Ya existe una copia en papelera para el anuncio ${carId}.`);
  }
  await mkdir(path.dirname(destination), { recursive: true });
  await rename(source, destination);
  return true;
}

export async function restoreCarImagesFromTrash(carId, hasImages) {
  const source = getCarDirectory(carId, true);
  const destination = getCarDirectory(carId);
  if (!(await directoryExists(source))) {
    if (await directoryExists(destination)) return false;
    if (hasImages) throw new Error(`No se encontraron las fotos en papelera para el anuncio ${carId}.`);
    return false;
  }
  if (await directoryExists(destination)) {
    throw new Error(`Ya existe almacenamiento activo para el anuncio ${carId}.`);
  }
  await rename(source, destination);
  return true;
}

export async function removeCarImages(carId) {
  await Promise.all([
    rm(getCarDirectory(carId), { recursive: true, force: true }),
    rm(getCarDirectory(carId, true), { recursive: true, force: true }),
  ]);
}

export async function removeStoredCarImages(carId, images) {
  const directory = getCarDirectory(carId);
  await Promise.all(images.flatMap(({ id }) => [
    rm(path.join(directory, `${id}.webp`), { force: true }),
    rm(path.join(directory, `${id}.avif`), { force: true }),
  ]));
}

export async function readCarImage(carId, imageId, format) {
  if (!IMAGE_ID_PATTERN.test(imageId)) throw new Error("Identificador de imagen no válido.");
  return readFile(path.join(getCarDirectory(carId), `${imageId}.${format}`));
}
