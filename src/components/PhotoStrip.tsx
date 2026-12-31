import { Icon } from "./Icon";

interface Photo {
  src: string;
  /** Says what the photo shows, such as "Kitchen". */
  description: string;
}

interface PhotoStripProps {
  /** Photos of this home only, never a stand-in from another one. */
  photos: readonly Photo[];
  onOpenAll: () => void;
}

const SHOWN_COUNT = 2;

export function PhotoStrip({ photos, onOpenAll }: PhotoStripProps) {
  if (photos.length === 0) {
    return (
      <div className="photos none">
        <div>
          <Icon name="building" size="large" />
          <span>No photos in the listing. Ask for some before you visit.</span>
        </div>
      </div>
    );
  }
  return (
    <div className="photos">
      {photos.slice(0, SHOWN_COUNT).map((photo) => (
        <img key={photo.src} src={photo.src} alt={photo.description} loading="lazy" />
      ))}
      {photos.length > SHOWN_COUNT && (
        <button type="button" onClick={onOpenAll}>
          <Icon name="plus" />
          <span>All {photos.length} photos</span>
        </button>
      )}
    </div>
  );
}
