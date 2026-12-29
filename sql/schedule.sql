SELECT t.name AS technician, s.slot, c.name AS customer, s.status
FROM schedule s JOIN technicians t ON t.id=s.tech
JOIN visits v ON v.id=s.visit JOIN customers c ON c.id=v.customer
WHERE s.day=current_date+1 ORDER BY t.name,s.slot;
