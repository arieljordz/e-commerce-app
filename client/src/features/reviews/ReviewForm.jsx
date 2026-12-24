import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { submitReview } from '../../services/engagementApi.js';
import { TextAreaField } from '../../components/ui/Fields.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { useFocusInvalid } from '../../components/ui/useFocusInvalid.js';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { formErrorsOf } from '../../utils/formErrors.js';
import { ICON_SM, PublishIcon, StarIcon } from '../../components/ui/icons.js';

const LABELS = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

/** Review of one product from a delivered order. Published after the store approves it. */
export function ReviewForm({ orderNumber, item, onCancel }) {
  const queryClient = useQueryClient();
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [missingRating, setMissingRating] = useState(false);
  const submit = useMutation({
    mutationFn: () =>
      submitReview(item.productId, {
        orderNumber,
        rating,
        title: title.trim() || null,
        body: body.trim() || null,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['order'] }),
  });
  const { fieldErrors, formError } = formErrorsOf(submit.error);
  const formRef = useFocusInvalid(submit.error);

  return (
    <form
      ref={formRef}
      className="space-y-3 rounded-lg border border-slate-200 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        setMissingRating(rating === 0);
        if (rating) submit.mutate();
      }}
    >
      <FormAlert>{formError}</FormAlert>
      <fieldset>
        <legend className="text-sm font-medium">Your rating for {item.productName}</legend>
        <div className="mt-1 flex flex-wrap gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <label
              key={n}
              className={`inline-flex min-h-11 cursor-pointer items-center gap-0.5 rounded border px-2 py-1 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-fern sm:min-h-0 ${rating === n ? 'border-pine bg-pine text-volt' : 'border-field'}`}
            >
              <input
                type="radio"
                name={`rating-${item.productId}`}
                className="sr-only"
                checked={rating === n}
                onChange={() => setRating(n)}
              />
              {Array.from({ length: n }, (_, i) => (
                <StarIcon key={i} size={ICON_SM} className="fill-current" />
              ))}
              <span className="sr-only">
                {n} stars, {LABELS[n]}
              </span>
            </label>
          ))}
        </div>
        {missingRating && (
          <p role="alert" className="mt-1 text-xs font-medium text-red-700">
            Choose a rating
          </p>
        )}
      </fieldset>
      <TextField
        label="Title (optional)"
        maxLength={100}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        error={fieldErrors.title}
      />
      <TextAreaField
        label="Your review (optional)"
        rows={3}
        maxLength={2000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        error={fieldErrors.body}
      />
      <div className="flex gap-2">
        <Button icon={PublishIcon} type="submit" loading={submit.isPending} loadingText="Sending…">
          Submit review
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
