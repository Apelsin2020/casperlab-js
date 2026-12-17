# CasperLab SDK для JavaScript и TypeScript

[Релиз 1.0.0](CHANGELOG.md) · [Безопасность](SECURITY.md) · [MIT](LICENSE)

Клиент [API кабинета CasperLab](https://lk.casperlab.ru/docs/api) для Node.js 22 и новее. В комплекте есть типы TypeScript.

В каталоге SDK выполните `npm ci` и `npm pack`. Установите полученный архив в своём проекте командой `npm install ./casperlab-sdk-1.0.0.tgz`.

Создайте токен с правом `vps:read` и передайте его через переменную окружения `CASPERLAB_API_TOKEN` на сервере. Не размещайте ключ в клиентском коде браузера.

```js
import { CasperLab } from '@casperlab/sdk'

const client = new CasperLab()
for (const vm of await client.vps.list()) {
  console.log(vm.id, vm.name, vm.status)
}
```

[Методы и необходимые права](README.md#methods) · [Примеры](examples/)

Списки услуг, VPS и транзакций загружаются целиком. Для доменов и счетов кабинет отдаёт до 500 последних записей. Счёт можно найти через `client.billing.invoices(number)`. Баланс возвращается строкой.

Команды питания отправляются сразу. При сетевой ошибке проверьте состояние VPS перед повторным вызовом.

Для локальной проверки используйте `npm test`. Команда `npm run test:live` обращается к реальному API и требует прав `billing:read`, `services:read`, `domains:read` и `vps:read`.

## Изменения и удаление (1.0.0)

Отмена услуги VPS уничтожает привязанную машину. Удаление VPS также может отменить услугу. Выберите одну операцию. Сначала проверьте расчёт возврата. После сетевого сбоя проверьте результат перед повтором. Ниже приведены независимые вызовы. Для отмены услуги и удаления VPS повторите соответствующий ID. Автопродление и отмена требуют `services:write`, предпросмотр — `services:read`. Для удаления VPS нужен `vps:write`, для чтения и записи DNS — `domains:read` и `domains:write`.

```
await client.services.setAutoRenew(serviceId, false)
await client.services.cancelPreview(serviceId)
await client.services.cancel(serviceId, confirmedServiceId)
await client.vps.delete(vmId, confirmedVmId)
await client.dns.list(domainId)
await client.dns.create(domainId, record)
await client.dns.update(domainId, old, record)
await client.dns.delete(domainId, record)
```

Для поиска DNS-записи используйте исходные type, subdomain и content. При записи можно передать ttl и priority. Пример JSON `{"type":"A","subdomain":"www","content":"192.0.2.1"}`.

## Операции в 1.0.0

[Каталог операций и прав токена](OPERATIONS.md) охватывает заказ VPS и смену тарифа, резервные копии, снапшоты, Firewall, базы и почту хостинга, домены, SSL, тикеты и вебхуки. Для записи подтвердите точное имя операции. Проверьте ID и стоимость перед заказом. Восстановление перезаписывает данные. После тайм-аута проверьте состояние до повтора. Ответы могут содержать секреты, не записывайте их в журнал.



```js
await client.execute('list_backups', { vm_id: 7 })
// await client.execute('create_snapshot', { vm_id: 7, name: 'before' }, 'create_snapshot')
```

## Инфраструктура в 0.4.0

Добавлены 30 операций. В [каталоге](OPERATIONS.md) указаны параметры и права для мониторинга, дисков, IP и PTR, копий в другом дата-центре, управления оплатой услуг и проверки скидок. Для disk_quote укажите прибавку в ГБ, для grow_disk и grow_system_disk задайте итоговый размер. Расширение необратимо. set_alerts заменяет все пять настроек. Удаление диска и восстановление копии требуют confirm=true и подтверждения имени операции. Перед списанием проверьте цену, после сбоя проверьте состояние услуги.

```js
await client.execute('disk_quote', { vm_id: 7, size_gb: 20 })
```

## Управление VPS в 0.5.0

[Каталог](OPERATIONS.md) включает 18 новых операций. Перед переустановкой или Rescue выберите один источник из node_images или node_iso_images. Для клона и переустановки нужен публичный SSH-ключ или пароль. Переустановка уничтожает данные. Сброс сети и переустановка требуют confirm=true и имени операции. Сверяйте стоимость клона и хранения образа. Для set_speed скопируйте mbps, monthly и charge из одного предложения vps_traffic. Не записывайте в журнал пароли, user_data, вывод приложения или данные консоли.

Передайте временный сеанс авторизованному браузеру по TLS. См. [подключение noVNC](examples/console.mjs).

```js
await client.execute('node_images', { vm_id: 7 })
// const session = await client.execute('vps_console', { vm_id: 7 }, 'vps_console')
```

## Хостинг в 0.6.0

Добавлены 84 маршрута. См. [каталог](OPERATIONS.md) для прав и параметров. Укажите service_id хостинга. Для записи повторите имя операции. Перед восстановлением явно выберите web, db, mail, cron и dns. Проверьте стоимость тарифа и опций. Git-деплой и загрузка могут перезаписать файлы. Используйте пути внутри web/. Файлы передаются в памяти, содержимое кодируется в base64. Временные ссылки и пароли храните вне журналов.



```js
await client.execute('hosting_domains', { service_id: 7 })
// await client.execute('deploy_git', { service_id: 7, domain: 'example.org' }, 'deploy_git')
```

## Домены, мониторинг, финансы и поддержка в 0.7.0

В [каталог](OPERATIONS.md) добавлены 52 операции. Для записи укажите точное имя операции в подтверждении. Перед оплатой проверьте счёт и платёжный профиль. После тайм-аута проверьте invoice_status до повтора. Перенос домена и приватность WHOIS могут быть платными.

Для download_attachment используйте stored_name из сообщения. Скачивания в SDK возвращают base64. Архив download_ssl может содержать закрытый ключ. Для webhook_secret нужен доступ webhooks:write. Храните файлы и пароли вне журналов.



```ts
import { CasperLab } from '@casperlab/sdk'

const client = new CasperLab({ token: process.env.CASPERLAB_API_TOKEN! })
const report = await client.execute('spend_report', { months: 3, group: 'category' })
```
