import { Router } from 'express';
import { cancelBooking, getMyBookings } from '../controllers/booking.controller';
import { authenticate } from '../middleware/auth.middleware';

const bookingRouter: Router = Router();

bookingRouter.use(authenticate);

bookingRouter.get('/me', getMyBookings);
bookingRouter.post('/:id/cancel', cancelBooking);

export default bookingRouter;
