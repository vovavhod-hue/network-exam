// 49 быстрых карточек для запоминания портов, уровней, формул, протоколов и CLI (Q22 и Q24–Q26 исключены)
window.FLASHCARDS_DATA = [
  // Порты
  { id:'fc1', cat:'Порты TCP/UDP', front:'HTTP и HTTPS', back:'HTTP — TCP 80\nHTTPS — TCP 443' },
  { id:'fc2', cat:'Порты TCP/UDP', front:'DNS', back:'UDP 53 (основной)\nTCP 53 (большие ответы > 512 Б и трансфер зон)' },
  { id:'fc3', cat:'Порты TCP/UDP', front:'DHCP (сервер и клиент)', back:'UDP 67 — сервер\nUDP 68 — клиент' },
  { id:'fc4', cat:'Порты TCP/UDP', front:'SMTP / SMTPS', back:'SMTP — TCP 25\nSMTPS — TCP 465 / 587\n(отправка почты)' },
  { id:'fc5', cat:'Порты TCP/UDP', front:'POP3 / POP3S', back:'POP3 — TCP 110\nPOP3S — TCP 995\n(«загрузи и удали»)' },
  { id:'fc6', cat:'Порты TCP/UDP', front:'IMAP / IMAPS', back:'IMAP — TCP 143\nIMAPS — TCP 993\n(копия ящика, оригинал на сервере)' },
  { id:'fc7', cat:'Порты TCP/UDP', front:'Telnet и SSH', back:'Telnet — TCP 23 (открытый текст)\nSSH — TCP 22 (шифрование)' },
  { id:'fc8', cat:'Порты TCP/UDP', front:'FTP и TFTP', back:'FTP — TCP 21 (управление), TCP 20 (данные)\nTFTP — UDP 69 (без пароля)' },
  { id:'fc11', cat:'Порты TCP/UDP', front:'RIP', back:'UDP 520 (дистанционно-векторная маршрутизация)' },
  { id:'fc12', cat:'Порты TCP/UDP', front:'BGP', back:'TCP 179 (между автономными системами, EGP)' },

  // OSI и заголовки
  { id:'fc13', cat:'OSI и TCP/IP', front:'7 уровней OSI (сверху вниз)', back:'7 Прикладной\n6 Представления\n5 Сеансовый\n4 Транспортный\n3 Сетевой\n2 Канальный\n1 Физический' },
  { id:'fc14', cat:'OSI и TCP/IP', front:'PDU на уровнях 4, 3, 2, 1', back:'L4: Сегмент (TCP) / Дейтаграмма (UDP)\nL3: Пакет (Packet)\nL2: Кадр (Frame)\nL1: Бит' },
  { id:'fc15', cat:'OSI и TCP/IP', front:'4 уровня TCP/IP ↔ OSI', back:'Прикладной ↔ L7–L5\nТранспортный ↔ L4\nМежсетевой (Internet) ↔ L3\nСетевого доступа ↔ L2–L1' },
  { id:'fc16', cat:'OSI и TCP/IP', front:'EtherType: IPv4, ARP, IPv6, 802.1Q', back:'IPv4 = 0x0800\nARP = 0x0806\nIPv6 = 0x86DD\n802.1Q (TPID) = 0x8100' },
  { id:'fc17', cat:'OSI и TCP/IP', front:'4 шага DHCP (DORA)', back:'D — Discover (клиент, broadcast)\nO — Offer (сервер)\nR — Request (клиент)\nA — Acknowledge (сервер)' },
  { id:'fc18', cat:'OSI и TCP/IP', front:'3 слоя верхних уровней (Тема 1.2)', back:'User plane (данные пользователя)\nControl plane (маршрутизация, DNS)\nManagement plane (SNMP, управление)' },
  { id:'fc19', cat:'OSI и TCP/IP', front:'Длина MAC, IPv4, IPv6', back:'MAC = 48 бит (6 байт, hex)\nIPv4 = 32 бита (4 октета)\nIPv6 = 128 бит (8 хекстетов через «:»)' },
  { id:'fc20', cat:'OSI и TCP/IP', front:'ARP Operation (0001 / 0002)', back:'0001 = ARP Request (запрос)\n0002 = ARP Reply (ответ)' },

  // Среда и устройства
  { id:'fc21', cat:'Среда и L1–L3', front:'Повторитель / Хаб / Коммутатор / Роутер — уровни', back:'Повторитель и Хаб — L1\nКоммутатор L2 и Мост — L2\nМаршрутизатор и MLS — L3' },
  { id:'fc22', cat:'Среда и L1–L3', front:'Домены на 24-портовом свитче (без VLAN)', back:'24 домена коллизий\n1 широковещательный домен' },
  { id:'fc23', cat:'Среда и L1–L3', front:'Макс. длина витой пары / MMF / SMF', back:'Витая пара — 100 м\nОптоволокно MMF — ~500 м\nОптоволокно SMF — ~10 км' },
  { id:'fc24', cat:'Среда и L1–L3', front:'CSMA/CD vs CSMA/CA', back:'CSMA/CD — Ethernet (обнаружение, jam)\nCSMA/CA — Wi-Fi (избегание, RTS/CTS)' },
  { id:'fc25', cat:'Среда и L1–L3', front:'DCE vs DTE на Serial-кабеле', back:'DCE — провайдер (задаёт скорость канала)\nDTE — маршрутизатор заказчика' },
  { id:'fc26', cat:'Среда и L1–L3', front:'Wi-Fi 4, 5, 6, 6E, 7 — стандарты и частоты', back:'4: 802.11n (2.4/5 ГГц)\n5: 802.11ac (только 5 ГГц)\n6/6E: 802.11ax (2.4/5/+6)\n7: 802.11be (2.4/5/6)' },

  // Адресация
  { id:'fc27', cat:'Адресация и VLSM', front:'Классы IPv4 (1-й октет и маска)', back:'A: 0–127 (/8, 255.0.0.0)\nB: 128–191 (/16, 255.255.0.0)\nC: 192–223 (/24, 255.255.255.0)\nD: 224–239 (multicast)\nE: 240–255 (резерв)' },
  { id:'fc28', cat:'Адресация и VLSM', front:'3 частных диапазона (RFC 1918)', back:'10.0.0.0/8 (255.0.0.0)\n172.16.0.0/12 (255.240.0.0)\n192.168.0.0/16 (255.255.0.0)' },
  { id:'fc29', cat:'Адресация и VLSM', front:'Спец. адреса RFC 3330', back:'0.0.0.0/8 — источник DHCP\n127.0.0.0/8 — loopback\n169.254.0.0/16 — link-local (нет DHCP)\n224.0.0.0/4 — multicast' },
  { id:'fc30', cat:'Адресация и VLSM', front:'Формула У. Одома и формулы подсетей/хостов', back:'N + S + H = 32\nПодсети = 2^S\nВсего адресов = 2^H\nДоступно хостам = 2^H − 2' },
  { id:'fc31', cat:'Адресация и VLSM', front:'Хосты и маски /25 .. /30', back:'/25 (.128) → 128 (126)\n/26 (.192) → 64 (62)\n/27 (.224) → 32 (30)\n/28 (.240) → 16 (14)\n/29 (.248) → 8 (6)\n/30 (.252) → 4 (2)' },
  { id:'fc32', cat:'Адресация и VLSM', front:'Почему 192.168.0.0 / 200 подсетей / 180 хостов — НЕВОЗМОЖНО?', back:'В классовой адресации 192.168.0.0 — класс C (/24): свободно только 8 бит.\nНужно S=8 (256 ≥ 200) + H=8 (254 ≥ 180) = 16 бит > 8!' },
  { id:'fc33', cat:'Адресация и VLSM', front:'Формула последнего октета маски VLSM', back:'256 − размер блока\n(напр. блок 64 → 256−64 = 192 → /26)' },

  // Коммутация (VLAN, STP, EtherChannel)
  { id:'fc34', cat:'VLAN / STP / LAG', front:'Поля тега IEEE 802.1Q (4 байта)', back:'TPID: 2 Б (0x8100)\nPCP: 3 бита (приоритет)\nCFI: 1 бит (0)\nVID: 12 бит (ID VLAN)' },
  { id:'fc35', cat:'VLAN / STP / LAG', front:'Зачем слово add в allowed vlan?', back:'switchport trunk allowed vlan add 4\nдобавляет VLAN к списку.\nБез add старый список затрётся!' },
  { id:'fc36', cat:'VLAN / STP / LAG', front:'Стоимости STP (10M / 100M / 1G / 10G)', back:'10 Мбит/с = 100\n100 Мбит/с = 19\n1 Гбит/с = 4\n10 Гбит/с = 2' },
  { id:'fc37', cat:'VLAN / STP / LAG', front:'Приоритет Root Bridge и таймеры STP', back:'Default Priority = 32768 (шаг 4096)\nHello = 2 с\nForward Delay = 15 с (L→F = 30 с)\nMax Age = 20 с' },
  { id:'fc38', cat:'VLAN / STP / LAG', front:'Состояния CST vs RSTP', back:'CST: Disabled, Blocking, Listening, Learning, Forwarding\nRSTP: Discarding, Learning, Forwarding' },
  { id:'fc39', cat:'VLAN / STP / LAG', front:'Режимы LACP vs PAgP', back:'LACP (IEEE): active / passive\nPAgP (Cisco): desirable / auto\nРучной: on + on\n(passive+passive и auto+auto = НЕТ)' },
  { id:'fc40', cat:'VLAN / STP / LAG', front:'Почему для EtherChannel лучше 2, 4 или 8 портов?', back:'Хэш Cisco вычисляет 8 значений (0–7).\nПри 3 или 6 портах распределение неравномерно!' },

  // Маршрутизация
  { id:'fc41', cat:'Маршрутизация', front:'Административная дистанция (AD): C, S, eBGP, EIGRP, OSPF, RIP', back:'C = 0  |  S = 1  |  eBGP = 20\nEIGRP = 90 (ext 170)\nOSPF = 110  |  RIP = 120' },
  { id:'fc42', cat:'Маршрутизация', front:'Таймеры и макс. хопы RIPv2', back:'Update = 30 с | Invalid = 180 с | Flush = 240 с\nМакс. = 15 хопов (16 = недостижимо)' },
  { id:'fc43', cat:'Маршрутизация', front:'3 таблицы EIGRP и Feasible Condition', back:'Neighbor, Topology, Global Routing\nFeasible Condition: AD(FS) < FD(Successor)' },
  { id:'fc44', cat:'Маршрутизация', front:'Метрика EIGRP vs OSPF', back:'EIGRP: K1–K5 (обычно BW + Delay)\nOSPF: RefBW / BW (RefBW = 100 Мбит/с → 1)' },
  { id:'fc45', cat:'Маршрутизация', front:'Выбор Router ID в OSPF (и опечатка в PDF)', back:'1) Ручной router-id\n2) НАИБОЛЬШИЙ Loopback\n3) НАИБОЛЬШИЙ активный физический IP\n(В PDF 2.4 ошибочно написано «наименьший»!)' },
  { id:'fc46', cat:'Маршрутизация', front:'Что значат [1/0] в show ip route?', back:'1 = AD (административная дистанция)\n0 = метрика' },

  // NAT, ACL и доступ
  { id:'fc47', cat:'NAT и ACL', front:'3 вида NAT', back:'Статический (1:1, доступ к серверу снаружи)\nДинамический (из пула IP)\nPAT / Overload (много:1 по портам, >60 000 сессий)' },
  { id:'fc48', cat:'NAT и ACL', front:'4 типа адресов NAT', back:'Inside local — частный IP хоста\nInside global — его публичный IP\nOutside local — IP цели изнутри\nOutside global — реальный IP цели' },
  { id:'fc49', cat:'NAT и ACL', front:'Номера Standard и Extended ACL', back:'Standard: 1–99 и 1300–1999 (1 параметр: IP src)\nExtended: 100–199 и 2000–2699 (5 параметров)' },
  { id:'fc50', cat:'NAT и ACL', front:'Правило размещения Standard и Extended ACL', back:'Standard — ближе к ПОЛУЧАТЕЛЮ\nExtended — ближе к ИСТОЧНИКУ\nВ конце всегда неявный deny ip any any!' },
  { id:'fc56', cat:'NAT и ACL', front:'Обязательные шаги включения SSH на Cisco', back:'hostname + ip domain-name\nusername ... secret ...\ncrypto key generate rsa\nline vty 0 15 → login local + transport input ssh' }
];
