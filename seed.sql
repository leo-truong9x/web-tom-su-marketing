-- Chạy lại để cập nhật giá; không ảnh hưởng đơn hàng (không chạm bảng orders).
DELETE FROM prices;
DELETE FROM products;
INSERT INTO products VALUES
(1,'tom-su-song','Tôm sú sống','Tôm bơi khỏe, giao trong ngày','Tôm sú nuôi tại Cà Mau, giữ sống trong bể nước. Dành cho nhà hàng hải sản và khách cần tôm tươi nhất.','Nhà hàng, quán ăn'),
(2,'tom-su-oxy','Tôm sú oxy','Đóng túi oxy, vận chuyển đường dài','Tôm đóng túi bơm oxy, còn sống khi tới nơi. Phù hợp giao đi tỉnh và đại lý.','Đại lý, nhà hàng xa'),
(3,'tom-su-dap-da','Tôm sú dập đá','Tươi ướp lạnh, tiện sơ chế','Tôm làm lạnh nhanh bằng đá, giữ độ tươi và độ chắc thịt. Giá mềm hơn tôm sống.','Gia đình, quán ăn, siêu thị'),
(4,'tom-su-hap-dong-iqf','Tôm sú hấp đông IQF','Hấp chín, cấp đông rời từng con','Tôm hấp chín rồi cấp đông IQF, từng con rời nhau, lấy bao nhiêu dùng bấy nhiêu. Rã đông là ăn.','Gia đình, siêu thị, cơ sở chế biến');
INSERT INTO prices VALUES
(1,1,'20 con/kg',520000),(2,1,'30 con/kg',420000),(3,1,'40 con/kg',350000),
(4,2,'20 con/kg',500000),(5,2,'30 con/kg',400000),(6,2,'40 con/kg',330000),
(7,3,'20 con/kg',450000),(8,3,'30 con/kg',360000),(9,3,'40 con/kg',300000),
(10,4,'20 con/kg',480000),(11,4,'30 con/kg',390000),(12,4,'40 con/kg',320000);
