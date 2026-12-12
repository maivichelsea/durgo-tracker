import { useState, type FormEvent } from 'react';
import { Button, Segmented } from '../../components/ui';
import { Field } from '../../components/fields';
import { Icon, type IconName } from '../../components/Icon';
import { ResponsiveSheet } from '../../components/Sheet';
import { CategoryBadge } from '../../components/CategoryIcon';
import { allCategories, CATEGORY_ICONS, toCategory } from '../../data/categories';
import { useStore } from '../../store/useStore';
import { useUI, type CategorySheetState } from '../../app/ui';

const TONES = [0, 1, 2, 3, 4, 5, 6, 7];
const norm = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/** Hoja global para crear o editar una categoría propia. */
export function CategorySheet() {
  const state = useUI((s) => s.categorySheet);
  const close = useUI((s) => s.closeCategory);
  if (!state) return null;
  return <CategorySheetBody key={'category' in state ? state.category.id : 'new'} state={state} onClose={close} />;
}

function CategorySheetBody({ state, onClose }: { state: CategorySheetState; onClose: () => void }) {
  const custom = useStore((s) => s.categories);
  const uses = useStore((s) => ('category' in state ? s.movements.filter((m) => m.category === state.category.id).length : 0));
  const toast = useUI((s) => s.toast);
  const editing = 'category' in state ? state.category : null;

  const [kind, setKind] = useState<'expense' | 'income'>(editing?.kind ?? ('kind' in state ? state.kind : 'expense'));
  const [label, setLabel] = useState(editing?.label ?? '');
  const [icon, setIcon] = useState<IconName>(editing ? toCategory(editing).icon : 'tag');
  const [tone, setTone] = useState(editing?.tone ?? 2);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  function submit(e: FormEvent) {
    e.preventDefault();
    const name = label.trim().replace(/\s+/g, ' ');
    if (!name) return setError('Escribe un nombre.');
    if (name.length > 40) return setError('Máximo 40 caracteres.');
    const taken = allCategories(kind, custom).some((c) => c.id !== editing?.id && norm(c.label) === norm(name));
    if (taken) return setError(`Ya tienes una categoría de ${kind === 'expense' ? 'gasto' : 'ingreso'} llamada así.`);

    const store = useStore.getState();
    const input = { kind, label: name, icon, tone };
    if (editing) {
      const before = editing;
      store.updateCategory(editing.id, input);
      toast({ text: 'Categoría actualizada', action: { label: 'Deshacer', run: () => useStore.getState().updateCategory(before.id, before) } });
    } else {
      const id = store.addCategory(input);
      if ('onCreated' in state) state.onCreated?.(id);
      toast({ text: `Categoría “${name}” creada` });
    }
    onClose();
  }

  function onDelete() {
    if (!editing) return;
    const gone = useStore.getState().removeCategory(editing.id);
    if (gone) {
      toast({
        text: `Categoría “${editing.label}” eliminada`,
        tone: 'info',
        action: { label: 'Deshacer', run: () => useStore.getState().restoreCategory(gone.category, gone.movementIds) },
      });
    }
    onClose();
  }

  const preview = { id: 'preview', label: label.trim() || 'Nueva categoría', icon, tone };

  const footer = confirmDelete ? (
    <div className="confirm">
      <p>
        ¿Eliminar “{editing?.label}”?{' '}
        {uses === 0 ? 'No tiene movimientos.' : uses === 1 ? 'Un movimiento queda sin categoría (no se borra).' : `${uses} movimientos quedan sin categoría (no se borran).`}
      </p>
      <div className="confirm__actions">
        <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
          Cancelar
        </Button>
        <Button variant="danger" onClick={onDelete}>
          Eliminar
        </Button>
      </div>
    </div>
  ) : (
    <>
      {editing && (
        <Button variant="danger" className="foot-left" onClick={() => setConfirmDelete(true)}>
          <Icon name="trash" size={16} />
          <span className="hide-xs">Eliminar</span>
        </Button>
      )}
      <Button variant="secondary" onClick={onClose}>
        Cancelar
      </Button>
      <Button type="submit" form="category-form">
        {editing ? 'Guardar' : 'Crear'}
      </Button>
    </>
  );

  return (
    <ResponsiveSheet open onClose={onClose} title={editing ? 'Editar categoría' : 'Nueva categoría'} footer={footer}>
      <form id="category-form" className="form" onSubmit={submit} noValidate>
        <div className="cat-preview">
          <CategoryBadge category={preview} size={48} />
          <span className="cat-preview__name">{preview.label}</span>
        </div>

        <Segmented
          label="Tipo de categoría"
          className="seg--block"
          options={[
            { value: 'expense', label: 'Gasto' },
            { value: 'income', label: 'Ingreso' },
          ]}
          value={kind}
          onChange={(v) => {
            setKind(v);
            setError('');
          }}
        />

        <Field label="Nombre" error={error}>
          {(id) => (
            <input
              id={id}
              className="input"
              data-autofocus
              maxLength={40}
              placeholder={kind === 'expense' ? 'Gimnasio, colegio, carro…' : 'Arriendo que me pagan, propinas…'}
              value={label}
              onChange={(e) => {
                setLabel(e.target.value);
                setError('');
              }}
            />
          )}
        </Field>

        <fieldset className="form__group">
          <legend className="field__label">Color</legend>
          <div className="tone-row" role="radiogroup" aria-label="Color">
            {TONES.map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={t === tone}
                aria-label={`Color ${t + 1}`}
                className={`tone ${t === tone ? 'is-on' : ''}`}
                style={{ background: `var(--c${t}-bg)`, color: `var(--c${t}-fg)` }}
                onClick={() => setTone(t)}
              >
                {t === tone && <Icon name="check" size={14} />}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="form__group">
          <legend className="field__label">Ícono</legend>
          <div className="icon-grid" role="radiogroup" aria-label="Ícono">
            {CATEGORY_ICONS.map((name) => (
              <button
                key={name}
                type="button"
                role="radio"
                aria-checked={name === icon}
                aria-label={name}
                className={`icon-pick ${name === icon ? 'is-on' : ''}`}
                onClick={() => setIcon(name)}
              >
                <Icon name={name} size={18} />
              </button>
            ))}
          </div>
        </fieldset>
      </form>
    </ResponsiveSheet>
  );
}
