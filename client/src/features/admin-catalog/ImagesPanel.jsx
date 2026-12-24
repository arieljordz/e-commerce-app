import { useId, useRef, useState } from 'react';
import {
  deleteProductImage,
  reorderProductImages,
  updateProductImage,
  uploadProductImage,
} from '../../services/adminCatalogApi.js';
import { useProductMutation } from './useProductMutation.js';
import { Button } from '../../components/ui/Button.jsx';
import { useConfirm } from '../../components/ui/useConfirm.jsx';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { Panel } from '../../components/ui/Fields.jsx';
import { imageUrl } from '../../utils/imageUrl.js';
import {
  DeleteIcon,
  ICON_SM,
  MoveDownIcon,
  MoveUpIcon,
  SaveIcon,
  UploadIcon,
} from '../../components/ui/icons.js';

const MAX_IMAGES = 10;
const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = 'image/jpeg,image/png,image/webp';

function UploadForm({ product }) {
  const fileRef = useRef(null);
  const [alt, setAlt] = useState('');
  const [localError, setLocalError] = useState(null);
  const fileId = useId();
  const upload = useProductMutation(
    product.id,
    ({ file, alt: text }) => uploadProductImage(product.id, file, text),
    {
      onSuccess: () => {
        setAlt('');
        if (fileRef.current) fileRef.current.value = '';
      },
    },
  );

  function submit(event) {
    event.preventDefault();
    const file = fileRef.current?.files?.[0];
    // Quick checks for a friendlier message; the API checks the actual bytes.
    if (!file) return setLocalError('Choose an image file.');
    if (!ACCEPT.split(',').includes(file.type))
      return setLocalError('Use a JPEG, PNG or WebP image.');
    if (file.size > MAX_BYTES) return setLocalError('Images must be 5 MB or smaller.');
    setLocalError(null);
    upload.mutate({ file, alt });
  }

  if (product.images.length >= MAX_IMAGES) {
    return (
      <p className="text-sm text-slate-600">This product has the maximum of {MAX_IMAGES} images.</p>
    );
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-3 rounded-md border border-dashed border-slate-300 p-4"
    >
      <FormAlert>{localError ?? upload.error?.message}</FormAlert>
      {upload.isSuccess && !localError && <FormAlert tone="success">Image uploaded.</FormAlert>}
      <div>
        <label htmlFor={fileId} className="block text-sm font-medium text-slate-800">
          Image file
        </label>
        <input
          id={fileId}
          ref={fileRef}
          type="file"
          accept={ACCEPT}
          className="mt-1 block w-full text-sm text-slate-700 file:mr-3 file:min-h-11 sm:file:min-h-0 file:rounded-md file:border file:border-slate-300 file:bg-white file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-900 hover:file:border-fern hover:file:bg-mint"
        />
        <p className="mt-1 text-xs text-slate-500">JPEG, PNG or WebP, up to 5 MB.</p>
      </div>
      <TextField
        label="Alt text"
        hint="Describes the image for people using screen readers."
        value={alt}
        onChange={(e) => setAlt(e.target.value)}
        maxLength={150}
      />
      <Button
        icon={UploadIcon}
        type="submit"
        variant="secondary"
        loading={upload.isPending}
        loadingText="Uploading…"
      >
        Upload image
      </Button>
    </form>
  );
}

/** Square icon-only button: the label is its accessible name and hover tooltip. */
function IconButton({ icon: Icon, label, tone, disabled, onClick }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-11 w-11 items-center justify-center rounded-md border border-slate-300 bg-white disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 sm:w-9 ${
        tone === 'danger'
          ? 'text-red-700 hover:border-red-200 hover:bg-red-50'
          : 'text-slate-700 hover:border-fern hover:bg-mint'
      }`}
    >
      <Icon size={ICON_SM} aria-hidden="true" />
    </button>
  );
}

function ImageItem({ product, image, index }) {
  const [alt, setAlt] = useState(image.alt);
  const ids = product.images.map((i) => i.id);
  const move = useProductMutation(product.id, (order) => reorderProductImages(product.id, order));
  const saveAlt = useProductMutation(product.id, (text) =>
    updateProductImage(product.id, image.id, text),
  );
  const remove = useProductMutation(product.id, () => deleteProductImage(product.id, image.id));
  const [confirm, confirmDialog] = useConfirm();
  const error = move.error ?? saveAlt.error ?? remove.error;

  function moveTo(target) {
    const order = [...ids];
    order.splice(index, 1);
    order.splice(target, 0, image.id);
    move.mutate(order);
  }

  const altId = useId();
  const position = `image ${index + 1}`;

  // Header row: thumbnail, position and the reorder/remove tools; the alt text gets the
  // card's full width underneath, so it stays readable in the narrow side column.
  return (
    <li className="space-y-3 rounded-lg border border-slate-200 p-3">
      <div className="flex items-start gap-3">
        <img
          src={imageUrl(image.url, { width: 200 })}
          alt={image.alt}
          className="h-20 w-20 shrink-0 rounded-md object-cover sm:h-16 sm:w-16"
        />
        <div className="min-w-0 flex-1 pt-0.5">
          <p className="text-sm font-semibold whitespace-nowrap">Image {index + 1}</p>
          {index === 0 && (
            <span className="mt-1 inline-block rounded bg-volt px-2 py-0.5 text-xs font-semibold text-pine">
              Cover
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <IconButton
            icon={MoveUpIcon}
            label={`Move ${position} up`}
            disabled={index === 0 || move.isPending}
            onClick={() => moveTo(index - 1)}
          />
          <IconButton
            icon={MoveDownIcon}
            label={`Move ${position} down`}
            disabled={index === ids.length - 1 || move.isPending}
            onClick={() => moveTo(index + 1)}
          />
          <IconButton
            icon={DeleteIcon}
            label={`Remove ${position}`}
            tone="danger"
            disabled={remove.isPending}
            onClick={async () => {
              const ok = await confirm({
                title: `Remove ${position}?`,
                description: image.alt
                  ? `“${image.alt}” will be deleted from this product.`
                  : 'It will be deleted from this product.',
                confirmLabel: 'Remove image',
                confirmIcon: DeleteIcon,
                tone: 'danger',
              });
              if (ok) remove.mutate();
            }}
          />
        </div>
      </div>
      <FormAlert>{error?.message}</FormAlert>
      {saveAlt.isSuccess && alt === image.alt && (
        <FormAlert tone="success">Alt text saved.</FormAlert>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          saveAlt.mutate(alt);
        }}
        className="space-y-1"
      >
        <label htmlFor={altId} className="block text-sm font-medium text-slate-800">
          Alt text<span className="sr-only"> for {position}</span>
        </label>
        <div className="flex gap-2">
          <input
            id={altId}
            value={alt}
            onChange={(e) => setAlt(e.target.value)}
            maxLength={150}
            placeholder="Describe the image"
            className="block min-h-11 w-full min-w-0 flex-1 rounded-md border border-field bg-white px-3 py-2 text-sm sm:min-h-0"
          />
          <Button
            icon={SaveIcon}
            type="submit"
            variant="secondary"
            className="shrink-0"
            loading={saveAlt.isPending}
            disabled={alt === image.alt}
          >
            Save
          </Button>
        </div>
      </form>
      {confirmDialog}
    </li>
  );
}

export function ImagesPanel({ product }) {
  return (
    <Panel title="Images" description="The first image is the cover shown in listings.">
      {product.images.length > 0 && (
        <ol className="space-y-3">
          {product.images.map((image, index) => (
            <ImageItem key={image.id} product={product} image={image} index={index} />
          ))}
        </ol>
      )}
      <UploadForm product={product} />
    </Panel>
  );
}
