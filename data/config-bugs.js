// 10 интерактивных задач «Найди ошибку в конфиге Cisco IOS» (реальные ловушки из лекций и экзамена)
window.CONFIG_BUGS = [
  {
    id: 'bug-1',
    num: 1,
    topicId: 7,
    title: 'Неверный режим команды ip default-gateway',
    prompt: 'Коммутатор настроен для удалённого управления из другой подсети, но Cisco IOS отклоняет команду шлюза. Найдите ошибочную строку.',
    lines: [
      'Switch(config)# interface vlan 1',
      'Switch(config-if)# ip address 192.168.10.2 255.255.255.0',
      'Switch(config-if)# no shutdown',
      'Switch(config-if)# ip default-gateway 192.168.10.1',
      'Switch(config-if)# exit'
    ],
    bugLines: [3],
    fix: 'Switch(config)# exit\nSwitch(config)# ip default-gateway 192.168.10.1',
    explanation: 'Классическая ловушка из лекции: команда `ip default-gateway` выполняется в режиме глобальной конфигурации `(config)#`, а НЕ внутри интерфейса `(config-if)#`!'
  },
  {
    id: 'bug-2',
    num: 2,
    topicId: 15,
    title: 'Интерфейс маршрутизатора остался выключенным',
    prompt: 'После настройки IP-адресов ПК не может пропинговать свой шлюз 192.168.1.1 (интерфейс в статусе administratively down). Какой строки не хватает — отметьте строку интерфейса, где пропущена команда включения.',
    lines: [
      'R1(config)# interface GigabitEthernet0/0',
      'R1(config-if)# description LAN-Office',
      'R1(config-if)# ip address 192.168.1.1 255.255.255.0',
      'R1(config-if)# exit',
      'R1(config)# ip route 0.0.0.0 0.0.0.0 10.0.0.2'
    ],
    bugLines: [3],
    fix: 'R1(config-if)# no shutdown',
    explanation: 'На маршрутизаторах Cisco все физические интерфейсы по умолчанию выключены (`administratively down`). Перед `exit` обязательно нужно выполнить `no shutdown`.'
  },
  {
    id: 'bug-3',
    num: 3,
    topicId: 19,
    title: 'Обычная маска вместо wildcard в ACL',
    prompt: 'Администратор хочет разрешить трафик от подсети 192.168.20.0/24 в стандартном ACL, но правило не работает. Найдите строку с ошибкой.',
    lines: [
      'R1(config)# ip access-list standard ALLOW-LAN',
      'R1(config-std-nacl)# permit 192.168.20.0 255.255.255.0',
      'R1(config-std-nacl)# exit',
      'R1(config)# interface g0/1',
      'R1(config-if)# ip access-group ALLOW-LAN out'
    ],
    bugLines: [1],
    fix: 'R1(config-std-nacl)# permit 192.168.20.0 0.0.0.255',
    explanation: 'В ACL (и в OSPF) используется инверсная маска — wildcard (`255.255.255.255 − маска`). Для `/24` это `0.0.0.255`, а не `255.255.255.0`.'
  },
  {
    id: 'bug-4',
    num: 4,
    topicId: 18,
    title: 'Перепутаны ip nat inside и outside',
    prompt: 'Внутренние ПК (Fa0/1) не получают выход в интернет (Fa0/0 — провайдер), счётчик NAT translations пуст. Найдите обе ошибочные строки.',
    lines: [
      'R1(config)# interface fa0/0',
      'R1(config-if)# description To-ISP',
      'R1(config-if)# ip nat inside',
      'R1(config-if)# interface fa0/1',
      'R1(config-if)# description To-LAN',
      'R1(config-if)# ip nat outside',
      'R1(config)# ip nat inside source list FOR-NAT interface fa0/0 overload'
    ],
    bugLines: [2, 5],
    fix: 'interface fa0/0 → ip nat outside\ninterface fa0/1 → ip nat inside',
    explanation: 'Направление NAT перепутано: внешний интерфейс к провайдеру (`fa0/0`) помечается как `ip nat outside`, а внутренний к локальной сети (`fa0/1`) — как `ip nat inside`.'
  },
  {
    id: 'bug-5',
    num: 5,
    topicId: 17,
    title: 'Несовпадение area и wildcard в OSPF',
    prompt: 'Маршрутизаторы R1 и R2 в одной подсети 10.0.0.0/30 не устанавливают соседство OSPF (R2 работает в area 0). Найдите строку с ошибками.',
    lines: [
      'R1(config)# router ospf 1',
      'R1(config-router)# router-id 1.1.1.1',
      'R1(config-router)# network 192.168.1.0 0.0.0.255 area 0',
      'R1(config-router)# network 10.0.0.0 255.255.255.252 area 1',
      'R1(config-router)# passive-interface g0/0'
    ],
    bugLines: [3],
    fix: 'R1(config-router)# network 10.0.0.0 0.0.0.3 area 0',
    explanation: 'Сразу две ошибки в одной команде: для `/30` wildcard равен `0.0.0.3` (не `255.255.255.252`), и номер зоны (`area`) на обоих концах канала должен совпадать (`area 0`).'
  },
  {
    id: 'bug-6',
    num: 6,
    topicId: 7,
    title: 'SSH не пускает локального пользователя и разрешает Telnet',
    prompt: 'Пользователь `admin` создан, RSA-ключ сгенерирован, но на коммутатор можно подключиться по незашифрованному Telnet, а вход по SSH под `admin` не работает. Найдите две ошибочные строки.',
    lines: [
      'SW1(config)# ip domain-name exam.local',
      'SW1(config)# username admin privilege 15 secret Str0ng!',
      'SW1(config)# line vty 0 15',
      'SW1(config-line)# login',
      'SW1(config-line)# transport input telnet',
      'SW1(config-line)# exit'
    ],
    bugLines: [3, 4],
    fix: 'SW1(config-line)# login local\nSW1(config-line)# transport input ssh',
    explanation: 'Для входа по созданной локальной учётной записи требуется `login local` (просто `login` ждёт пароль линии `password`). А чтобы отключить Telnet и оставить только шифрованный SSH — `transport input ssh`.'
  },
  {
    id: 'bug-7',
    num: 7,
    topicId: 11,
    title: 'Несовпадение Native VLAN на транке',
    prompt: 'На SW2 на транке настроен `switchport trunk native vlan 99`. В логах SW1 сыплется предупреждение `%CDP-4-NATIVE_VLAN_MISMATCH`. Найдите проблемную строку на SW1.',
    lines: [
      'SW1(config)# interface fa0/24',
      'SW1(config-if)# switchport mode trunk',
      'SW1(config-if)# switchport trunk allowed vlan 10,20,99',
      'SW1(config-if)# switchport trunk native vlan 1',
      'SW1(config-if)# no shutdown'
    ],
    bugLines: [3],
    fix: 'SW1(config-if)# switchport trunk native vlan 99',
    explanation: 'Native VLAN (нетегированные кадры 802.1Q) обязан совпадать на обоих концах транкового линка. Иначе возникают ошибки CDP и риск VLAN hopping.'
  },
  {
    id: 'bug-8',
    num: 8,
    topicId: 12,
    title: 'Router-on-a-Stick без инкапсуляции dot1Q',
    prompt: 'Настроен сабинтерфейс для VLAN 20, но Cisco IOS пишет: `% Configuring IP routing on a LAN subinterface is only allowed if that subinterface is already configured as part of an IEEE 802.10, IEEE 802.1Q, or ISL vLAN.` Найдите строку, перед которой забыли `encapsulation dot1Q 20`.',
    lines: [
      'R1(config)# interface fa0/0',
      'R1(config-if)# no shutdown',
      'R1(config-if)# interface fa0/0.20',
      'R1(config-subif)# ip address 192.168.20.1 255.255.255.0',
      'R1(config-subif)# exit'
    ],
    bugLines: [3],
    fix: 'R1(config-subif)# encapsulation dot1Q 20\nR1(config-subif)# ip address 192.168.20.1 255.255.255.0',
    explanation: 'На сабинтерфейсе маршрутизатора (Router-on-a-Stick) сначала необходимо указать тег `encapsulation dot1Q <VLAN_ID>`, и только после этого назначать `ip address`.'
  },
  {
    id: 'bug-9',
    num: 9,
    topicId: 15,
    title: 'Next-hop в статическом маршруте указывает на самого себя',
    prompt: 'У R1 адрес на канале к R2 — `10.0.0.1/30`, у R2 — `10.0.0.2/30`. Пакеты в сеть `192.168.30.0/24` (за R2) никуда не доходят. Найдите ошибку.',
    lines: [
      'R1(config)# interface s0/0/0',
      'R1(config-if)# ip address 10.0.0.1 255.255.255.252',
      'R1(config-if)# no shutdown',
      'R1(config-if)# exit',
      'R1(config)# ip route 192.168.30.0 255.255.255.0 10.0.0.1'
    ],
    bugLines: [4],
    fix: 'R1(config)# ip route 192.168.30.0 255.255.255.0 10.0.0.2',
    explanation: 'Next-hop в команде `ip route` — это IP-адрес СОСЕДНЕГО маршрутизатора (`10.0.0.2`), а не свой собственный интерфейс (`10.0.0.1`).'
  },
  {
    id: 'bug-10',
    num: 10,
    topicId: 19,
    title: 'Нарушен порядок правил в расширенном ACL',
    prompt: 'Нужно запретить входящий Telnet (TCP 23) к веб-серверу `210.210.0.2`, а остальной трафик к нему разрешить. Но Telnet всё равно проходит! Найдите две строки, которые нужно поменять местами.',
    lines: [
      'R1(config)# ip access-list extended FROM-OUTSIDE',
      'R1(config-ext-nacl)# permit ip any host 210.210.0.2',
      'R1(config-ext-nacl)# deny tcp any host 210.210.0.2 eq 23',
      'R1(config-ext-nacl)# interface fa0/0',
      'R1(config-if)# ip access-group FROM-OUTSIDE in'
    ],
    bugLines: [1, 2],
    fix: '1) deny tcp any host 210.210.0.2 eq telnet\n2) permit ip any host 210.210.0.2',
    explanation: 'ACL проверяется строго сверху вниз до ПЕРВОГО совпадения. Общий `permit ip any host 210.210.0.2` пропускает вообще всё, включая Telnet, поэтому частный `deny` должен стоять ВЫШЕ.'
  }
];
