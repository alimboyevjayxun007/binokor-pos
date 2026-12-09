import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderTree, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  Breadcrumb, Button, Card, ConfirmModal, EmptyState, ErrorBlock, Field, Input,
  Modal, PageHeader, RowActions, Select, Skeleton, TableToolbar, Textarea, toast,
} from '@/shared/ui';
import { apiErrorMessage, deleteItem, getList, patchItem, postItem } from '@/shared/lib/api';
import { qk } from '@/shared/lib/queryKeys';
import { can, useAuth } from '@/features/auth/auth.store';
import type { Category } from '@/shared/types/domain';

const categorySchema = z.object({
  name: z.string().trim().min(2, "Kategoriya nomi kamida 2 ta belgidan iborat bo'lishi kerak"),
  parent_id: z.string(),
  description: z.string(),
});

type CategoryFormValues = z.infer<typeof categorySchema>;

const EMPTY_FORM: CategoryFormValues = { name: '', parent_id: '', description: '' };

export default function CategoriesPage() {
  const queryClient = useQueryClient();
  const user = useAuth((s) => s.user);
  const canManage = can(user, 'categories.manage');

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: qk.categories.list({ limit: 200 }),
    queryFn: () => getList<Category>('/categories', { limit: 200 }),
  });

  const allRows = data?.data ?? [];
  const roots = allRows.filter((c) => c.parent_id === null);
  const childrenOf = (rootId: number) => allRows.filter((c) => c.parent_id === rootId);
  const ildizSoni = roots.length;
  const ichkiSoni = allRows.length - roots.length;

  const query = search.trim().toLowerCase();
  const tree = roots
    .map((root) => {
      const children = childrenOf(root.id);
      if (!query) return { root, children };
      const rootMatches = root.name.toLowerCase().includes(query);
      const matchedChildren = children.filter((c) => c.name.toLowerCase().includes(query));
      if (!rootMatches && matchedChildren.length === 0) return null;
      return { root, children: rootMatches ? children : matchedChildren };
    })
    .filter((row): row is { root: Category; children: Category[] } => row !== null);

  const form = useForm<CategoryFormValues>({ resolver: zodResolver(categorySchema), defaultValues: EMPTY_FORM });

  function openCreate() {
    setEditing(null);
    form.reset(EMPTY_FORM);
    setModalOpen(true);
  }

  function openEdit(category: Category) {
    setEditing(category);
    form.reset({
      name: category.name,
      parent_id: category.parent_id ? String(category.parent_id) : '',
      description: category.description ?? '',
    });
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditing(null);
  }

  const invalidate = () => queryClient.invalidateQueries({ queryKey: qk.categories.all() });

  const createMutation = useMutation({
    mutationFn: (payload: CategoryFormValues) =>
      postItem<Category>('/categories', {
        name: payload.name,
        parent_id: payload.parent_id ? Number(payload.parent_id) : null,
        description: payload.description || null,
      }),
    onSuccess: () => {
      invalidate();
      toast.success("Kategoriya qo'shildi");
      closeModal();
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: CategoryFormValues) =>
      patchItem<Category>(`/categories/${editing?.id}`, {
        name: payload.name,
        parent_id: payload.parent_id ? Number(payload.parent_id) : null,
        description: payload.description || null,
      }),
    onSuccess: () => {
      invalidate();
      toast.success("O'zgarishlar saqlandi");
      closeModal();
    },
    onError: (err) => toast.error(apiErrorMessage(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteItem(`/categories/${id}`),
    onSuccess: () => {
      invalidate();
      toast.success("Kategoriya o'chirildi");
      setDeleting(null);
    },
    onError: (err) => {
      toast.error(apiErrorMessage(err));
      setDeleting(null);
    },
  });

  const onSubmit = form.handleSubmit((values) => {
    if (editing) updateMutation.mutate(values);
    else createMutation.mutate(values);
  });

  const saving = createMutation.isPending || updateMutation.isPending;
  const rootOptions = roots.filter((r) => r.id !== editing?.id);

  return (
    <>
      <Breadcrumb items={[{ label: 'Bosh sahifa', to: '/' }, { label: 'Kategoriyalar' }]} />

      <PageHeader
        title="Kategoriyalar"
        subtitle={`${ildizSoni} ta asosiy va ${ichkiSoni} ta ichki kategoriya`}
        actions={canManage ? (
          <Button variant="primary" icon={<Plus size={18} />} onClick={openCreate}>Yangi kategoriya</Button>
        ) : undefined}
      />

      <div className="flex flex-col gap-5">
        <TableToolbar>
          <div className="relative w-[280px]">
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: 'var(--neutral-400)' }}
            />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Kategoriya nomi bo'yicha qidirish"
              className="input--icon-left"
              aria-label="Kategoriyalarni qidirish"
            />
          </div>
        </TableToolbar>

        {isError ? (
          <ErrorBlock message="Kategoriyalarni yuklab bo'lmadi." onRetry={() => refetch()} />
        ) : isLoading ? (
          <div className="flex flex-col gap-4">
            {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} height={96} />)}
          </div>
        ) : tree.length === 0 ? (
          <EmptyState
            title="Kategoriyalar topilmadi"
            description="Filtr shartlarini o'zgartirib ko'ring yoki yangi kategoriya qo'shing."
            action={canManage ? (
              <Button variant="primary" icon={<Plus size={18} />} onClick={openCreate}>Yangi kategoriya</Button>
            ) : undefined}
          />
        ) : (
          <div className="flex flex-col gap-4">
            {tree.map(({ root, children }) => (
              <Card key={root.id}>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="flex items-center justify-center shrink-0"
                      style={{ width: 36, height: 36, borderRadius: 'var(--r-md)', background: 'var(--brand-100)', color: 'var(--brand-700)' }}
                      aria-hidden
                    >
                      <FolderTree size={18} />
                    </span>
                    <span className="t-h3 truncate">{root.name}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="t-small muted whitespace-nowrap">{root.product_count ?? 0} ta mahsulot</span>
                    {canManage ? (
                      <RowActions>
                        <button type="button" className="icon-btn" aria-label="Tahrirlash" onClick={() => openEdit(root)}>
                          <Pencil size={16} />
                        </button>
                        <button type="button" className="icon-btn" aria-label="O'chirish" onClick={() => setDeleting(root)}>
                          <Trash2 size={16} />
                        </button>
                      </RowActions>
                    ) : null}
                  </div>
                </div>

                {children.length > 0 ? (
                  <div className="flex flex-col mt-3" style={{ borderTop: '1px solid var(--border)' }}>
                    {children.map((child) => (
                      <div
                        key={child.id}
                        className="flex items-center justify-between gap-3 py-2"
                        style={{ borderBottom: '1px solid var(--border)' }}
                      >
                        <div className="flex items-center gap-2 min-w-0 pl-2">
                          <span aria-hidden style={{ color: 'var(--neutral-400)' }}>—</span>
                          <span className="t-body truncate">{child.name}</span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="t-small muted whitespace-nowrap">{child.product_count ?? 0} ta mahsulot</span>
                          {canManage ? (
                            <RowActions>
                              <button type="button" className="icon-btn" aria-label="Tahrirlash" onClick={() => openEdit(child)}>
                                <Pencil size={16} />
                              </button>
                              <button type="button" className="icon-btn" aria-label="O'chirish" onClick={() => setDeleting(child)}>
                                <Trash2 size={16} />
                              </button>
                            </RowActions>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}
              </Card>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={closeModal}
        title={editing ? 'Kategoriyani tahrirlash' : "Yangi kategoriya qo'shish"}
        footer={
          <>
            <button type="button" className="btn btn--secondary btn--md" onClick={closeModal}>
              <span>Bekor qilish</span>
            </button>
            <button type="button" className="btn btn--primary btn--md" onClick={() => onSubmit()} disabled={saving}>
              <span>Saqlash</span>
            </button>
          </>
        }
      >
        <form className="flex flex-col gap-4" onSubmit={onSubmit}>
          <Field label="Nomi" error={form.formState.errors.name?.message}>
            <Input {...form.register('name')} invalid={!!form.formState.errors.name} />
          </Field>
          <Field label="Ota kategoriya" optional>
            <Select {...form.register('parent_id')}>
              <option value="">Yo'q (asosiy kategoriya)</option>
              {rootOptions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
          <Field label="Tavsif" optional>
            <Textarea rows={3} {...form.register('description')} />
          </Field>
        </form>
      </Modal>

      <ConfirmModal
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && deleteMutation.mutate(deleting.id)}
        title="Kategoriyani o'chirish"
        description={`"${deleting?.name}" kategoriyasini o'chirishni tasdiqlaysizmi? Agar bu kategoriyada mahsulotlar mavjud bo'lsa, o'chirish amalga oshmaydi.`}
        loading={deleteMutation.isPending}
      />
    </>
  );
}
