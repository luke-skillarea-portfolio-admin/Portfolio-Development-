// Folders are flat Subfolder rows; nesting lives in the name ("Root > Child").
// These helpers keep that convention in one place.

export const FOLDER_SEPARATOR = ' > ';

export const isRootFolder = (folder) => !folder.name.includes(FOLDER_SEPARATOR);

export const folderLeafName = (folder) => folder.name.split(FOLDER_SEPARATOR).pop();

export const folderItemCount = (folder) =>
    (folder.video_count || 0) + (folder.photo_post_count || 0);

export const childFoldersOf = (root, folders) =>
    folders.filter((f) => f.name.startsWith(root.name + FOLDER_SEPARATOR));

/** Folder clicked in the feed: by id when known, else by full name ("Root > Child"). */
export const findFolder = (folders, { id, name }) =>
    folders.find((f) => (id != null ? f.id === id : f.name === name)) || null;

export const parentFolderOf = (folder, folders) => {
    if (isRootFolder(folder)) return null;
    const rootName = folder.name.split(FOLDER_SEPARATOR)[0];
    return folders.find((f) => f.name === rootName) || null;
};
