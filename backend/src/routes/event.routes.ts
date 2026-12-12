import { Router } from 'express';
import { bookEvent } from '../controllers/booking.controller';
import {
  createEvent,
  deleteEvent,
  listUpcomingEvents,
  searchEvents,
  updateEvent,
} from '../controllers/event.controller';
import { authenticate } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/authorization.middleware';

const eventRouter: Router = Router();

eventRouter.use(authenticate);

eventRouter.get('/', listUpcomingEvents);
eventRouter.get('/search', searchEvents);
eventRouter.post('/', requireRole('ADMIN'), createEvent);
eventRouter.post('/:id/book', bookEvent);
eventRouter.put('/:id', requireRole('ADMIN'), updateEvent);
eventRouter.delete('/:id', requireRole('ADMIN'), deleteEvent);

export default eventRouter;
