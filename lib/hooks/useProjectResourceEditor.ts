import { useState } from 'react';
import { isProjectResourceQuantity, isProjectResourceTime, newProjectResourceId, PROJECT_RESOURCE_MAX_DATES, projectResourceDates, type ProjectResourceBooking, type ProjectResourceInventoryItem } from '@/lib/types/projectResources';
import { useProjectResourceSchedule } from '@/lib/hooks/useProjectResourceSchedule';

export function useProjectResourceEditor(projectId: string, date: string) {
  const schedule = useProjectResourceSchedule(projectId, date);
  const [draft, setDraft] = useState<ProjectResourceBooking | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  const handleBegin = (booking?: ProjectResourceBooking) => {
    setNotice('');
    setRemoveId(null);
    setDraft(booking
      ? { ...booking, startDate: booking.startDate ?? date, endDate: booking.endDate ?? date }
      : { id: newProjectResourceId(),
        kind: 'equipment', resourceName: '', purpose: '', start: '09:00', end: '10:00', startDate: date, endDate: date });
  };

  const handleSave = async () => {
    if (!schedule.schedule?.canEdit || !draft) return;
    if (!draft.resourceName.trim() || !isProjectResourceTime(draft.start) || !isProjectResourceTime(draft.end)) {
      setNotice('Enter a resource name and valid times in HH:MM format.');
      return;
    }
    const { startDate = date, endDate = date, quantity = 1, ...booking } = draft;
    const supportsQuantities = schedule.schedule.quantityVersion === 1;
    if (!isProjectResourceQuantity(quantity)) {
      setNotice('Choose a whole number from 1 to 999.');
      return;
    }
    const dates = projectResourceDates(startDate, endDate, draft.start, draft.end);
    if (dates.length === 0) {
      setNotice(`The end must be after the start. A reservation can span up to ${PROJECT_RESOURCE_MAX_DATES} calendar dates.`);
      return;
    }
    if (!dates.includes(date)) {
      setNotice('Keep the day you are viewing in the reservation. Edit from the first day to shorten it further.');
      return;
    }
    if (startDate !== endDate && schedule.schedule.rangeVersion !== 1) {
      setNotice('Multi-day reservations are unavailable. Reload before trying again.');
      return;
    }
    setNotice('');
    const saved = await schedule.request({
      action: 'save', projectId, date, expectedRevision: schedule.schedule.revision,
      booking: {
        ...booking,
        ...(startDate !== endDate ? { startDate, endDate } : {}),
        ...(supportsQuantities ? { quantity } : {}),
      },
    });
    if (saved) {
      setDraft(null);
      setNotice('Reservation saved.');
    }
  };

  const handleRemove = async () => {
    if (!schedule.schedule?.canEdit || !removeId) return;
    const removed = await schedule.request({
      action: 'remove', projectId, date, expectedRevision: schedule.schedule.revision, bookingId: removeId,
    });
    if (removed) {
      setRemoveId(null);
      setNotice('Reservation removed.');
    }
  };

  const handleSaveInventory = async (item: ProjectResourceInventoryItem, expectedInventoryRevision: number): Promise<boolean> => {
    const current = schedule.schedule;
    if (!current?.canEdit || !current.inventory) return false;
    setNotice('');
    const saved = await schedule.request({
      action: 'save_inventory', projectId, date, expectedInventoryRevision, item,
    });
    if (saved) setNotice(item.archived ? 'Resource retired.' : 'Resource inventory updated.');
    return saved;
  };

  return { ...schedule, draft, setDraft, removeId, setRemoveId, notice, handleBegin, handleSave, handleRemove, handleSaveInventory };
}
