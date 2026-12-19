// 7 интерактивных CLI-лабораторных работ по вопросам экзамена (Q7, Q8, Q11, Q14, Q15, Q18, Q19)
window.CLI_LABS = [
  {
    id: 'cli-ssh',
    topicId: 7,
    title: 'Q7: Настройка SSH (и Telnet) на коммутаторе Cisco',
    source: 'Тема 1.6',
    goal: 'Выполните базовые шаги удалённого защищённого управления коммутатором Switch-Test с доменом test.ru, локальным пользователем admin, SVI Vlan1 (192.168.1.254/24) и только SSH на линиях VTY.',
    steps: [
      { prompt: 'Switch>', cmd: 'enable', alt: ['en'], desc: 'Перейти в привилегированный режим' },
      { prompt: 'Switch#', cmd: 'configure terminal', alt: ['conf t'], desc: 'Войти в режим глобальной конфигурации' },
      { prompt: 'Switch(config)#', cmd: 'hostname Switch-Test', alt: [], desc: 'Задать имя коммутатора (обязательно для SSH)' },
      { prompt: 'Switch-Test(config)#', cmd: 'ip domain-name test.ru', alt: ['ip domain name test.ru'], desc: 'Задать имя домена (обязательно для RSA-ключа)' },
      { prompt: 'Switch-Test(config)#', cmd: 'username admin privilege 15 secret cisco123', alt: ['username admin secret cisco123', 'username admin privilege 15 password cisco123'], desc: 'Создать локального пользователя' },
      { prompt: 'Switch-Test(config)#', cmd: 'enable secret priv123', alt: ['enable secret cisco'], desc: 'Задать зашифрованный пароль привилегированного режима' },
      { prompt: 'Switch-Test(config)#', cmd: 'crypto key generate rsa', alt: ['crypto key generate rsa modulus 1024'], desc: 'Сгенерировать ключи RSA (модуль 1024 бита)' },
      { prompt: 'Switch-Test(config)#', cmd: 'line vty 0 15', alt: ['line vty 0 4'], desc: 'Перейти к настройке виртуальных терминальных линий' },
      { prompt: 'Switch-Test(config-line)#', cmd: 'login local', alt: [], desc: 'Использовать локальную базу пользователей' },
      { prompt: 'Switch-Test(config-line)#', cmd: 'transport input ssh', alt: ['transport input all'], desc: 'Разрешить только SSH (или all для Telnet+SSH)' },
      { prompt: 'Switch-Test(config-line)#', cmd: 'interface vlan 1', alt: ['int vlan 1', 'int vlan1'], desc: 'Открыть интерфейс управления VLAN 1' },
      { prompt: 'Switch-Test(config-if)#', cmd: 'ip address 192.168.1.254 255.255.255.0', alt: [], desc: 'Назначить IP-адрес коммутатору' },
      { prompt: 'Switch-Test(config-if)#', cmd: 'no shutdown', alt: ['no shut'], desc: 'Включить интерфейс VLAN 1' },
      { prompt: 'Switch-Test(config-if)#', cmd: 'copy running-config startup-config', alt: ['wr mem', 'write memory', 'copy run start', 'do copy run start', 'do wr mem'], desc: 'Сохранить конфигурацию в NVRAM' }
    ]
  },
  {
    id: 'cli-ftp-tftp',
    topicId: 8,
    title: 'Q8: Бэкап и работа с FTP / TFTP клиентом',
    source: 'Тема 1.2 + дополнение',
    goal: 'Настройте учётные данные FTP и выполните резервное копирование running-config на TFTP- и FTP-серверы 192.168.1.10, а затем посмотрите базовые команды клиента на ПК.',
    steps: [
      { prompt: 'Switch#', cmd: 'ping 192.168.1.10', alt: [], desc: 'Проверить сетевую связность до сервера' },
      { prompt: 'Switch#', cmd: 'copy running-config tftp:', alt: ['copy run tftp:', 'copy running-config tftp'], desc: 'Отправить текущую конфигурацию на TFTP-сервер (UDP 69, без пароля)' },
      { prompt: 'Switch#', cmd: 'configure terminal', alt: ['conf t'], desc: 'Войти в глобальную конфигурацию для параметров FTP' },
      { prompt: 'Switch(config)#', cmd: 'ip ftp username cisco', alt: [], desc: 'Указать имя пользователя FTP-сервера' },
      { prompt: 'Switch(config)#', cmd: 'ip ftp password cisco', alt: [], desc: 'Указать пароль для FTP-сервера' },
      { prompt: 'Switch(config)#', cmd: 'end', alt: ['exit'], desc: 'Вернуться в привилегированный режим' },
      { prompt: 'Switch#', cmd: 'copy running-config ftp:', alt: ['copy run ftp:', 'copy running-config ftp'], desc: 'Сохранить конфигурацию на FTP-сервер (TCP 21/20)' },
      { prompt: 'PC>', cmd: 'ftp 192.168.1.10', alt: [], desc: 'Подключиться FTP-клиентом с ПК к серверу (затем логин/пароль, dir, put/get, quit)' }
    ]
  },
  {
    id: 'cli-vlan',
    topicId: 11,
    title: 'Q11: Создание VLAN, Access и Trunk портов',
    source: 'Тема 2.1',
    goal: 'Создайте VLAN 2 (Dir-ya), переведите порты Fa0/1–2 в режим access для VLAN 2, а порт Fa0/24 сделайте trunk, добавив VLAN 3 без перезаписи списка.',
    steps: [
      { prompt: 'SW1#', cmd: 'configure terminal', alt: ['conf t'], desc: 'Войти в глобальную конфигурацию' },
      { prompt: 'SW1(config)#', cmd: 'vlan 2', alt: [], desc: 'Создать VLAN 2' },
      { prompt: 'SW1(config-vlan)#', cmd: 'name Dir-ya', alt: ['name dir-ya'], desc: 'Дать VLAN понятное имя' },
      { prompt: 'SW1(config-vlan)#', cmd: 'interface range fastEthernet 0/1-2', alt: ['interface range fa0/1-2', 'int range fa0/1-2'], desc: 'Выбрать диапазон портов для ПК' },
      { prompt: 'SW1(config-if-range)#', cmd: 'switchport mode access', alt: [], desc: 'Перевести порты в режим доступа (без тегов 802.1Q)' },
      { prompt: 'SW1(config-if-range)#', cmd: 'switchport access vlan 2', alt: [], desc: 'Назначить порты в VLAN 2' },
      { prompt: 'SW1(config-if-range)#', cmd: 'interface fastEthernet 0/24', alt: ['interface fa0/24', 'int fa0/24'], desc: 'Выбрать магистральный порт к другому коммутатору' },
      { prompt: 'SW1(config-if)#', cmd: 'switchport mode trunk', alt: [], desc: 'Включить режим магистрали (trunk)' },
      { prompt: 'SW1(config-if)#', cmd: 'switchport trunk allowed vlan 2', alt: [], desc: 'Разрешить на транке VLAN 2' },
      { prompt: 'SW1(config-if)#', cmd: 'switchport trunk allowed vlan add 3', alt: [], desc: 'Добавить VLAN 3 (ключевое слово add сохраняет VLAN 2!)' },
      { prompt: 'SW1(config-if)#', cmd: 'switchport trunk native vlan 99', alt: [], desc: 'Изменить Native VLAN по умолчанию (VLAN 1) для безопасности' },
      { prompt: 'SW1#', cmd: 'show interfaces trunk', alt: ['show int trunk', 'do show interfaces trunk'], desc: 'Проверить активные транки и разрешённые VLAN' }
    ]
  },
  {
    id: 'cli-etherchannel',
    topicId: 14,
    title: 'Q14: Агрегирование каналов EtherChannel (LACP)',
    source: 'Тема 2.2',
    goal: 'Безопасно соберите порты Fa0/1–2 в Port-channel 1 по открытому протоколу LACP в активном режиме и проверьте статус.',
    steps: [
      { prompt: 'SW1(config)#', cmd: 'interface range fa0/1-2', alt: ['interface range fastEthernet 0/1-2', 'int range fa0/1-2'], desc: 'Выбрать одинаковые физические порты (до 8; лучше 2, 4 или 8)' },
      { prompt: 'SW1(config-if-range)#', cmd: 'shutdown', alt: ['shut'], desc: 'Временно отключить порты, чтобы STP не заблокировал сборку' },
      { prompt: 'SW1(config-if-range)#', cmd: 'channel-group 1 mode active', alt: [], desc: 'Включить агрегирование по LACP (active)' },
      { prompt: 'SW1(config-if-range)#', cmd: 'no shutdown', alt: ['no shut'], desc: 'Поднять порты после настройки обеих сторон' },
      { prompt: 'SW1(config)#', cmd: 'interface port-channel 1', alt: ['int po1', 'int port-channel 1'], desc: 'Открыть созданный логический интерфейс' },
      { prompt: 'SW1(config-if)#', cmd: 'switchport mode trunk', alt: [], desc: 'Применить режим trunk (перенесётся на физические порты)' },
      { prompt: 'SW1#', cmd: 'show etherchannel summary', alt: ['do show etherchannel summary'], desc: 'Проверить флаги SU (L2 в работе) и P (порт в группе)' }
    ]
  },
  {
    id: 'cli-static',
    topicId: 15,
    title: 'Q15: Статическая маршрутизация и проверка',
    source: 'Тема 2.3',
    goal: 'Пропишите маршрут к подсети 192.168.2.0/24 через соседа 10.0.0.2, маршрут по умолчанию через провайдера 213.234.10.1 и проверьте таблицу маршрутизации.',
    steps: [
      { prompt: 'Router#', cmd: 'configure terminal', alt: ['conf t'], desc: 'Войти в глобальную конфигурацию' },
      { prompt: 'Router(config)#', cmd: 'ip route 192.168.2.0 255.255.255.0 10.0.0.2', alt: [], desc: 'Добавить статический маршрут (код S, [1/0])' },
      { prompt: 'Router(config)#', cmd: 'ip route 0.0.0.0 0.0.0.0 213.234.10.1', alt: [], desc: 'Добавить маршрут по умолчанию (default route)' },
      { prompt: 'Router(config)#', cmd: 'end', alt: ['exit'], desc: 'Выйти в привилегированный режим' },
      { prompt: 'Router#', cmd: 'show ip route', alt: ['sh ip route'], desc: 'Убедиться, что появились записи C и S' },
      { prompt: 'Router#', cmd: 'show arp', alt: ['sh arp'], desc: 'Проверить ARP-таблицу маршрутизатора' }
    ]
  },
  {
    id: 'cli-nat',
    topicId: 18,
    title: 'Q18: NAT Overload (PAT) и статический проброс',
    source: 'Тема 2.5',
    goal: 'Разметьте внешний/внутренний интерфейсы, создайте стандартный ACL FOR-NAT для 192.168.2.0/24, включите PAT (overload) и опубликуйте веб-сервер 192.168.3.2:80.',
    steps: [
      { prompt: 'Router(config)#', cmd: 'interface fa0/0', alt: ['int fa0/0', 'interface FastEthernet0/0'], desc: 'Открыть внешний интерфейс к провайдеру' },
      { prompt: 'Router(config-if)#', cmd: 'ip nat outside', alt: [], desc: 'Пометить интерфейс как внешний (outside)' },
      { prompt: 'Router(config-if)#', cmd: 'interface fa0/1.2', alt: ['int fa0/1.2', 'interface FastEthernet0/1.2'], desc: 'Открыть внутренний сабинтерфейс LAN' },
      { prompt: 'Router(config-if)#', cmd: 'ip nat inside', alt: [], desc: 'Пометить интерфейс как внутренний (inside)' },
      { prompt: 'Router(config)#', cmd: 'ip access-list standard FOR-NAT', alt: [], desc: 'Создать ACL для выбора транслируемых адресов' },
      { prompt: 'Router(config-std-nacl)#', cmd: 'permit 192.168.2.0 0.0.0.255', alt: [], desc: 'Разрешить подсеть 192.168.2.0/24 (wildcard 0.0.0.255)' },
      { prompt: 'Router(config)#', cmd: 'ip nat inside source list FOR-NAT interface fa0/0 overload', alt: ['ip nat inside source list FOR-NAT interface FastEthernet0/0 overload'], desc: 'Включить PAT (NAT Overload) на внешнем интерфейсе' },
      { prompt: 'Router(config)#', cmd: 'ip nat inside source static tcp 192.168.3.2 80 213.234.10.2 80', alt: [], desc: 'Статический проброс TCP 80 на внутренний веб-сервер' },
      { prompt: 'Router#', cmd: 'show ip nat translations', alt: ['sh ip nat translations', 'do sh ip nat translations'], desc: 'Проверить таблицу активных трансляций NAT' }
    ]
  },
  {
    id: 'cli-acl',
    topicId: 19,
    title: 'Q19: Расширенный именованный ACL (FROM-OUTSIDE)',
    source: 'Тема 3.1',
    goal: 'Запретите входящий Telnet к публичному адресу 210.210.0.2, разрешите остальной IP-трафик к нему (правильный порядок!), примените ACL на вход Fa0/0 и проверьте список.',
    steps: [
      { prompt: 'Router(config)#', cmd: 'ip access-list extended FROM-OUTSIDE', alt: [], desc: 'Создать расширенный именованный ACL' },
      { prompt: 'Router(config-ext-nacl)#', cmd: 'deny tcp any host 210.210.0.2 eq telnet', alt: ['deny tcp any host 210.210.0.2 eq 23'], desc: 'Сначала частный запрет Telnet (выше общего permit!)' },
      { prompt: 'Router(config-ext-nacl)#', cmd: 'permit ip any host 210.210.0.2', alt: [], desc: 'Затем разрешить остальной трафик к 210.210.0.2' },
      { prompt: 'Router(config-ext-nacl)#', cmd: 'interface fa0/0', alt: ['int fa0/0', 'interface FastEthernet0/0'], desc: 'Перейти на интерфейс Fa0/0' },
      { prompt: 'Router(config-if)#', cmd: 'ip access-group FROM-OUTSIDE in', alt: [], desc: 'Применить ACL на входящий трафик (in)' },
      { prompt: 'Router#', cmd: 'show access-list', alt: ['show access-lists', 'do sh access-li'], desc: 'Проверить строки и счётчики совпадений' }
    ]
  }
];
