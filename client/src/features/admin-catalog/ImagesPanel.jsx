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
import { DeleteIcon, SaveIcon, UploadIcon } from '../../components/ui/icons.js';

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
      <div>
        <label htmlFor={fileId} className="block text-sm font-medium text-slate-800">
          Image file
        </label>
        <input
          id={fileId}
          ref={fileRef}
          type="file"
          accept={ACCEPT}
          className="mt-1 block text-sm"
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

  return (
    <li className="flex flex-col gap-3 rounded-md border border-slate-200 p-3 sm:flex-row">
      <img
        src={imageUrl(image.url, { width: 200 })}
        alt={image.alt}
        className="h-24 w-24 shrink-0 rounded object-cover"
      />
      <div className="min-w-0 flex-1 space-y-2">
        <FormAlert>{error?.message}</FormAlert>
        {index === 0 && <p className="text-xs font-medium text-slate-600">Cover image</p>}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            saveAlt.mutate(alt);
          }}
          className="flex flex-wrap items-end gap-2"
        >
          <TextField
            label={`Alt text for image ${index + 1}`}
            value={alt}
            onChange={(e) => setAlt(e.target.value)}
            maxLength={150}
            className="min-w-0 flex-1"
          />
          <Button
            icon={SaveIcon}
            type="submit"
            variant="secondary"
            loading={saveAlt.isPending}
            disabled={alt === image.alt}
          >
            Save
          </Button>
        </form>
        <div className="flex flex-wrap gap-3">
          <Button
            variant="link"
            disabled={index === 0 || move.isPending}
            onClick={() => moveTo(index - 1)}
          >
            Move up<span className="sr-only"> image {index + 1}</span>
          </Button>
          <Button
            variant="link"
            disabled={index === ids.length - 1 || move.isPending}
            onClick={() => moveTo(index + 1)}
          >
            Move down<span className="sr-only"> image {index + 1}</span>
          </Button>
          <Button
            icon={DeleteIcon}
            variant="link"
            loading={remove.isPending}
            onClick={async () => {
              const ok = await confirm({
                title: 'Remove this image?',
                description: image.alt
                  ? `“${image.alt}” will be deleted from this product.`
                  : 'It will be deleted from this product.',
                confirmLabel: 'Remove image',
                confirmIcon: DeleteIcon,
                tone: 'danger',
              });
              if (ok) remove.mutate();
            }}
          >
            Remove<span className="sr-only"> image {index + 1}</span>
          </Button>
        </div>
        {confirmDialog}
      </div>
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
