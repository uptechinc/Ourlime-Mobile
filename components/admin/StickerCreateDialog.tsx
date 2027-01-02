import { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { toast } from 'sonner-native';
import AdminDialog from '@/components/admin/AdminDialog';
import { AdminChoiceList } from '@/components/admin/AdminReviewCard';
import AdminState from '@/components/admin/AdminState';
import { ADMIN_MIN_TOUCH, radius, space, type } from '@/lib/admin/adminTokens';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { AdminWorkspaceService, type AdminStickerFields } from '@/lib/services/AdminWorkspaceService';

type StickerCreateDialogProps = {
	kind: 'stickers' | 'sticker_packs';
	onClose: () => void;
	/** The record is saved; the list should load again. */
	onCreated: () => void;
};
type Field = { key: keyof AdminStickerFields; label: string; placeholder: string };

const workspaceService = AdminWorkspaceService.getInstance();
const EMPTY_FIELDS: AdminStickerFields = { name: '', description: '', icon: '', folder: '', keywords: '', category: '', packId: '', imageUrl: '' };
const PACK_FIELDS: readonly Field[] = [
	{ key: 'name', label: 'Pack name', placeholder: 'e.g. Reactions' },
	{ key: 'folder', label: 'Folder under images/stickers', placeholder: 'reactions' },
	{ key: 'description', label: 'Description (optional)', placeholder: 'Short description' },
	{ key: 'icon', label: 'Icon (optional)', placeholder: '/images/stickers/reactions/Laughing.png' },
];
const STICKER_FIELDS: readonly Field[] = [
	{ key: 'name', label: 'Sticker name', placeholder: 'e.g. Thumbs Up' },
	{ key: 'imageUrl', label: 'Image path', placeholder: '/images/stickers/reactions/thumbs-up.png' },
	{ key: 'keywords', label: 'Search words, separated by commas (optional)', placeholder: 'happy, smile, lol' },
	{ key: 'category', label: 'Category (optional)', placeholder: 'e.g. reaction' },
];

/** New sticker pack or new sticker. The picture itself must already be on the website, as with the website's form. */
export default function StickerCreateDialog({ kind, onClose, onCreated }: StickerCreateDialogProps) {
	const { colors } = useAppTheme();
	const isPack = kind === 'sticker_packs';
	const [fields, setFields] = useState<AdminStickerFields>(EMPTY_FIELDS);
	const [packs, setPacks] = useState<{ id: string; name: string }[] | null>(null);
	const [packsError, setPacksError] = useState(false);
	const [attempt, setAttempt] = useState(0);
	const [error, setError] = useState('');
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		if (isPack) return undefined;
		let active = true;
		setPacksError(false);
		workspaceService.fetchStickerPackOptions()
			.then((options) => { if (active) setPacks(options); })
			.catch((loadError: unknown) => {
				console.error('[StickerCreateDialog.loadPacks] Error:', loadError instanceof Error ? loadError.message : loadError);
				if (active) setPacksError(true);
			});
		return () => { active = false; };
	}, [attempt, isPack]);

	const canSave = Boolean(fields.name.trim()) && Boolean(isPack ? fields.folder.trim() : fields.packId && fields.imageUrl.trim());
	const handleCreate = async (): Promise<void> => {
		if (busy || !canSave) return;
		setBusy(true);
		setError('');
		try {
			await workspaceService.createStickerRecord(kind, fields);
			toast.success(isPack ? 'Pack added.' : 'Sticker added.');
			onCreated();
			onClose();
		} catch (createError: unknown) {
			console.error('[StickerCreateDialog.handleCreate] Error:', createError instanceof Error ? createError.message : createError);
			setError(createError instanceof Error ? createError.message : 'It could not be added. Please try again.');
		} finally {
			setBusy(false);
		}
	};

	return (
		<AdminDialog
			visible
			title={isPack ? 'New sticker pack' : 'New sticker'}
			description="Members can use it as soon as it is added. The picture must already be on the website."
			confirmLabel={isPack ? 'Add pack' : 'Add sticker'}
			tone="positive"
			busy={busy}
			confirmDisabled={!canSave}
			onConfirm={() => void handleCreate()}
			onClose={() => { if (!busy) onClose(); }}
		>
			<View style={{ gap: space.md }}>
				{(isPack ? PACK_FIELDS : STICKER_FIELDS).map((field) => (
					<View key={field.key} style={{ gap: space.xs }}>
						<Text style={[type.label, { color: colors.secondaryText }]}>{field.label}</Text>
						<TextInput
							value={fields[field.key]}
							onChangeText={(value) => { setFields((current) => ({ ...current, [field.key]: value })); setError(''); }}
							editable={!busy}
							autoCapitalize={field.key === 'name' || field.key === 'description' ? 'sentences' : 'none'}
							placeholder={field.placeholder}
							placeholderTextColor={colors.mutedText}
							accessibilityLabel={field.label}
							style={[type.body, { minHeight: ADMIN_MIN_TOUCH, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text }]}
						/>
					</View>
				))}
				{isPack ? null
					: packsError ? <AdminState kind="inlineError" message="The packs could not be loaded." onRetry={() => setAttempt((value) => value + 1)} />
						: packs === null ? <Text style={[type.meta, { color: colors.mutedText }]}>Loading packs…</Text>
							: packs.length === 0 ? <Text style={[type.body, { color: colors.secondaryText }]}>Add a pack first.</Text>
								: <AdminChoiceList label="Pack" value={fields.packId || null} disabled={busy} onChange={(packId) => setFields((current) => ({ ...current, packId }))} options={packs.map((pack) => ({ value: pack.id, label: pack.name }))} />}
				{error ? <AdminState kind="inlineError" message={error} /> : null}
			</View>
		</AdminDialog>
	);
}
