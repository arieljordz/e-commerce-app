import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { adminKeys, useAdminCategories } from '../../features/admin-catalog/queries.js';
import { createCategory, deleteCategory, updateCategory } from '../../services/adminCatalogApi.js';
import { TextField } from '../../components/ui/TextField.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { useConfirm } from '../../components/ui/useConfirm.jsx';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { CheckboxField, Panel, SelectField } from '../../components/ui/Fields.jsx';
import { EmptyState, QueryState } from '../../components/ui/QueryState.jsx';
import { formErrorsOf } from '../../utils/formErrors.js';
import { DeleteIcon, EditIcon, SaveIcon } from '../../components/ui/icons.js';

const EMPTY = { name: '', slug: '', parentId: '', sortOrder: '0', isActive: true };

function toBody(form, { includeSlug }) {
  const body = {
    name: form.name,
    parentId: form.parentId || null,
    sortOrder: Number.parseInt(form.sortOrder, 10) || 0,
    isActive: form.isActive,
  };
  if (includeSlug && form.slug.trim()) body.slug = form.slug.trim();
  return body;
}

function CategoryForm({
  initial = EMPTY,
  parents,
  submitLabel,
  onSubmit,
  onCancel,
  pending,
  error,
}) {
  const [form, setForm] = useState(initial);
  const { fieldErrors, formError } = formErrorsOf(error);
  const set = (key) => (event) =>
    setForm((f) => ({
      ...f,
      [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value,
    }));

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(form);
      }}
      className="@container space-y-3"
    >
      <FormAlert>{formError}</FormAlert>
      {/* Two fields per row only when the form's own box is wide enough (≈28rem), so it
          stacks in the narrow side column but not when editing a row in the wide list. */}
      <div className="grid gap-3 @md:grid-cols-2">
        <TextField
          label="Name"
          value={form.name}
          onChange={set('name')}
          required
          maxLength={60}
          error={fieldErrors.name}
        />
        <TextField
          label="URL slug"
          hint="Optional. Generated from the name if empty."
          value={form.slug}
          onChange={set('slug')}
          maxLength={80}
          error={fieldErrors.slug}
        />
        <SelectField
          label="Parent"
          value={form.parentId}
          onChange={set('parentId')}
          error={fieldErrors.parentId}
        >
          <option value="">None (top level)</option>
          {parents.map((parent) => (
            <option key={parent.id} value={parent.id}>
              {parent.name}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Sort order"
          type="number"
          value={form.sortOrder}
          onChange={set('sortOrder')}
          hint="Lower numbers show first."
          error={fieldErrors.sortOrder}
        />
      </div>
      <CheckboxField
        label="Visible in the store"
        checked={form.isActive}
        onChange={set('isActive')}
      />
      <div className="flex gap-2">
        <Button icon={SaveIcon} type="submit" loading={pending} loadingText="Saving…">
          {submitLabel}
        </Button>
        {onCancel && (
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

function CategoryRow({ category, parents, depth }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: adminKeys.categories });
    queryClient.invalidateQueries({ queryKey: ['categories'] });
  };
  const save = useMutation({
    mutationFn: (form) => updateCategory(category.id, toBody(form, { includeSlug: true })),
    onSuccess: () => {
      setEditing(false);
      refresh();
    },
  });
  const remove = useMutation({ mutationFn: () => deleteCategory(category.id), onSuccess: refresh });
  const [confirm, confirmDialog] = useConfirm();

  if (editing) {
    return (
      <li className="rounded-md border border-slate-200 p-3">
        <CategoryForm
          initial={{
            name: category.name,
            slug: category.slug,
            parentId: category.parentId ?? '',
            sortOrder: String(category.sortOrder),
            isActive: category.isActive,
          }}
          parents={parents.filter((p) => p.id !== category.id)}
          submitLabel="Save category"
          onSubmit={(form) => save.mutate(form)}
          onCancel={() => setEditing(false)}
          pending={save.isPending}
          error={save.error}
        />
      </li>
    );
  }

  return (
    <li className={`flex flex-wrap items-center justify-between gap-2 py-2 ${depth ? 'pl-6' : ''}`}>
      <div>
        <p className="text-sm font-medium">
          {depth > 0 && <span aria-hidden="true">↳ </span>}
          {category.name}
          {!category.isActive && <span className="ml-2 text-xs text-slate-500">(hidden)</span>}
        </p>
        <p className="text-xs text-slate-500">/{category.slug}</p>
      </div>
      <div className="flex items-center gap-3">
        <Button
          icon={EditIcon}
          variant="link"
          onClick={() => setEditing(true)}
          aria-label={`Edit ${category.name}`}
        >
          Edit
        </Button>
        <Button
          icon={DeleteIcon}
          variant="link"
          aria-label={`Delete ${category.name}`}
          loading={remove.isPending}
          onClick={async () => {
            const ok = await confirm({
              title: `Delete “${category.name}”?`,
              description:
                'This can’t be undone. A category that still has subcategories or products can’t be deleted; hide it instead.',
              confirmLabel: 'Delete category',
              confirmIcon: DeleteIcon,
              tone: 'danger',
            });
            if (ok) remove.mutate();
          }}
        >
          Delete
        </Button>
      </div>
      {remove.error && (
        <div className="w-full">
          <FormAlert>{remove.error.message}</FormAlert>
        </div>
      )}
      {confirmDialog}
    </li>
  );
}

export function AdminCategoriesPage() {
  const categories = useAdminCategories();
  const queryClient = useQueryClient();
  const [formKey, setFormKey] = useState(0);
  const create = useMutation({
    mutationFn: (form) => createCategory(toBody(form, { includeSlug: true })),
    onSuccess: () => {
      setFormKey((k) => k + 1);
      queryClient.invalidateQueries({ queryKey: adminKeys.categories });
      queryClient.invalidateQueries({ queryKey: ['categories'] });
    },
  });

  return (
    <div className="max-w-6xl space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">Categories</h1>
      <QueryState query={categories} loadingLabel="Loading categories…">
        {(tree) => (
          // Phones/tablets: the add form, then the list. Desktop: the list takes the wide
          // column and the add form stays in view in a side column.
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <div className="min-w-0 lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1 lg:self-start">
              <Panel title="Add a category" description="Categories can be nested one level deep.">
                <CategoryForm
                  key={formKey}
                  parents={tree}
                  submitLabel="Add category"
                  onSubmit={(form) => create.mutate(form)}
                  pending={create.isPending}
                  error={create.error}
                />
                {create.isSuccess && <FormAlert tone="success">Category added.</FormAlert>}
              </Panel>
            </div>
            <div className="min-w-0 lg:col-start-1 lg:row-start-1">
              <Panel title="All categories">
                {tree.length ? (
                  <ul className="divide-y divide-slate-100">
                    {tree.map((category) => (
                      <li key={category.id}>
                        <ul>
                          <CategoryRow category={category} parents={tree} depth={0} />
                          {category.children.map((child) => (
                            <CategoryRow key={child.id} category={child} parents={tree} depth={1} />
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState title="No categories yet">Add your first category.</EmptyState>
                )}
              </Panel>
            </div>
          </div>
        )}
      </QueryState>
    </div>
  );
}
