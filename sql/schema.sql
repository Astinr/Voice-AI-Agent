CREATE TEMP TABLE customers(id int primary key, name text, blocked boolean default false);
CREATE TEMP TABLE technicians(id int primary key, name text);
CREATE TEMP TABLE visits(id int primary key, customer int references customers, day date default current_date+1);
CREATE TEMP TABLE waiting_list(position int primary key, customer int references customers, status text default 'ready');
CREATE TEMP TABLE responses(visit int references visits, keypad text, reply text);
CREATE TEMP TABLE schedule(visit int primary key references visits, tech int not null references technicians,
 day date not null default current_date+1, slot text not null, status text,
 UNIQUE(tech, day, slot));
INSERT INTO customers(id,name) SELECT i,'Home '||i FROM generate_series(1,14) i;
INSERT INTO technicians VALUES(1,'Asha'),(2,'Dev'),(3,'Neel');
INSERT INTO visits(id,customer) SELECT i,i FROM generate_series(1,10) i;
INSERT INTO waiting_list(position,customer) SELECT i,i+10 FROM generate_series(1,4) i;
INSERT INTO schedule(visit,tech,slot,status)
 SELECT id,1+(id-1)%3,(ARRAY['09:00','11:00','14:00','16:00'])[1+(id-1)/3],'hold' FROM visits;

