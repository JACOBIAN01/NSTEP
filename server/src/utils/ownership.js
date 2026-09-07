import { AppError } from './AppError.js'

// Shared by every place a slot is already loaded and needs an ownership check
// before acting on it: slotService's deleteSlot/getSlotRoster/setSlotOpenState
// and bookingService's removeBooking. Silent when there's no slot at all — the
// caller reports that as its own 404; this only ever escalates an existing
// slot belonging to someone else to 403.
export function assertOwnsSlot(slot, adminUsername, message = 'This slot belongs to another admin.') {
  if (slot && slot.adminUsername !== adminUsername) {
    throw new AppError(message, 403, 'FORBIDDEN')
  }
}
