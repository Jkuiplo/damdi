# Dämdi на AWS · защита за 6–8 минут

По разделу 4 документа «Проект 13-15 неделя» у команды 10–12 минут. Первые 4 минуты занимает презентация, оставшиеся 6–8 минут отведены на демонстрацию и вопросы. Предполагается, что замена Yandex Cloud на AWS согласована.

## Что прямо требует комиссия

| Дословно из раздела 4 | Что вывести на экран |
|---|---|
| «Принудительное удаление одного из подов в Kubernetes (kubectl delete pod ...) или имитация сбоя мастер-хоста БД — система должна автоматически восстановить штатную работу без потери данных.» | Удалить один Pod, показать новый Ready, запросы к каталогу и ту же запись после восстановления. Вариант с RDS приведён в конце. |
| «Генерация потока HTTP-запросов (через k6, Apache JMeter или ab) с демонстрацией срабатывания HPA (увеличения числа подов) и отображения всплеска нагрузки на дашборде Yandex Monitoring.» | k6, HPA 2 → 3, третий Ready и всплеск RPS в CloudWatch. |
| «Демонстрация развертывания или изменения тестового окружения командой terraform plan / terraform apply из консоли.» | Изменить окно времени дашборда учебного стенда, показать diff и результат в AWS. |

Для первого пункта достаточно одного сценария. По модулю Г сама БД всё равно должна быть отказоустойчивой. Покажи Multi-AZ даже если удаляешь Pod.

## До защиты · один раз

Работай из корня этой копии проекта. Для запуска AWS с нуля используй [RUNBOOK](RUNBOOK.md), в командах с абсолютным путём подставляй корень текущего репозитория. Не запускай две копии Terraform с одним AWS state одновременно. Нужны поднятые EKS, RDS, установленный Helm-релиз, рабочий HTTPS, инициализированные стеки dns, eks, logging и настроенный alert_email. Нужны Bash, aws, kubectl, terraform, jq, curl и k6.

В каждом терминале установи профиль и регион. Убедись, что аккаунт учебный.

```bash
export AWS_PROFILE=damdi AWS_REGION=ap-southeast-2
export KUBECONFIG="$HOME/.kube/damdi-defense"
aws sts get-caller-identity
aws eks update-kubeconfig --name damdi --alias damdi --kubeconfig "$KUBECONFIG"
```

### Выбрать режим наблюдения

Для одного терминала нужен Python 3 с curses, UTF-8 и цветной терминал. Панель использует kubectl, Metrics Server и периодический GET каталога. Она работает без Container Insights. Полноэкранная панель показывает запросы k6 со стороны генератора. Для пункта ТЗ о графике нагрузки отдельно покажи RPS балансировщика в CloudWatch.

### Включить графики Kubernetes до репетиции

Если нужны именно CPU и RAM узлов в CloudWatch, выполни этот шаг. Для одного RPS достаточно обновить logging. Если обновлять ничего не хочешь, покажи рост HTTP requests / min на прежнем дашборде. В таком случае пропусти следующие команды установки. Для показа изменения окна через Terraform сначала обнови logging на репетиции. При выключенном аддоне два графика узлов будут пустыми.

В локальный файл `infra/aws/eks/terraform.tfvars` добавь или обнови одну строку, сохрани остальные параметры.

```hcl
enable_container_insights = true
```

По умолчанию сбор выключен из-за тарификации. [Аддон AWS](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/install-CloudWatch-Observability-EKS-addon.html) получает роль через Pod Identity. Оставляем существующий Fluent Bit для логов. [Метрики узлов](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/Container-Insights-metrics-enhanced-EKS.html) поступают в ContainerInsights. После завершения можно вернуть false и применить план eks. Исторические логи и другие ресурсы могут продолжить тарифицироваться.

Для уже работающего стенда проверь планы по очереди. Если локальный backend ещё не настроен, сначала выполни в соответствующем стеке `terraform init -backend-config=../backend.hcl`. При неожиданной замене, удалении ресурсов или смене версий остановись и проверь причины. Не подтверждай вслепую.

```bash
terraform -chdir=infra/aws/eks plan
terraform -chdir=infra/aws/eks apply
terraform -chdir=infra/aws/logging plan
terraform -chdir=infra/aws/logging apply
aws eks describe-addon --cluster-name damdi --addon-name amazon-cloudwatch-observability --query 'addon.[status,health.issues]'
kubectl -n amazon-cloudwatch get pods
terraform -chdir=infra/aws/logging output -raw dashboard_url
```

Открой полученный URL. Дождись ACTIVE и линий CPU и RAM для узлов. Дай CloudWatch несколько минут. Выбери последние 15 минут и автообновление. В отдельной вкладке открой сайт. Проверь работу демо до защиты.

```bash
./scripts/cloud/defense.sh check
kubectl -n damdi describe hpa restaurant-service
```

Нужны две готовые реплики restaurant-service, численное значение CPU в TARGETS, успешный HTTP 200, MultiAZ True, разные зоны и available. Проверь столбец NODE у Pod. Размещение на разных узлах важно при отказе узла. Удаление одного Pod проверяет только восстановление Pod.

Если HPA уже на максимуме после старта Java, дождись снижения нагрузки и возврата к двум репликам. Стабилизация уменьшения занимает минимум около 120 секунд после высоких рекомендаций. Выполни пробный load заранее. Продолжительность и число запросов сами по себе не гарантируют рост CPU.

## Во время защиты · один терминал

```bash
./scripts/cloud/defense.sh board
```

Минимум 32 столбца и 17 строк. От 81 столбца справа появляется история. Увеличь шрифт для проектора. Переключи клавиатуру на английский. Загрузка данных при входе занимает несколько секунд.

| Клавиша | Действие |
|---|---|
| D → Y | Удалить один готовый Pod после проверки, что их минимум два |
| L → Y | Запустить двухминутную нагрузку k6 |
| Esc при подтверждении | Отменить выбор. Подтверждение истекает через 6 секунд |
| Q без открытого подтверждения | Выйти и прервать активный k6 |

Верхняя строка HTTP показывает последнее измерение, время ответа и число ошибок среди всех проб с момента открытия. Пробы идут последовательно с паузой в секунду. Ниже показаны готовые Pod и желаемое число реплик HPA. Метка на шкале CPU указывает порог. Пять последних символов имени различают Pod. Номер узла присваивается по сортировке имён в kubectl top nodes. Внизу отдельная статистика k6. Цвета дополняют текст. Жёлтый обозначает переход или ожидание, зелёный — готовность, красный — ошибку.

### 0:00–2:00 · удаление Pod

В сайте открой карточку ресторана и запомни ID, название и цену блюда. Для более сильной проверки заранее сохрани уникальную правку описания тестового блюда. Дождись двух готовых реплик и нескольких HTTP 200. Покажи разные узлы, нажми D, затем Y. Покажи исчезновение одного имени, новое имя и возврат к двум готовым репликам. Пока Pod запускается, следи за счётчиком сбоев. Перезагрузи карточку и сверь запись.

**Что сказать.** «ReplicaSet восстанавливает заданное число экземпляров. Service направляет запросы готовым Pod. Данные ресторана хранятся в PostgreSQL. Вот та же запись после восстановления». Если failures равен нулю, скажи, что среди измеренных запросов ошибок не было. Это выборка, она не исключает кратких сбоев между запросами.

### 2:00–4:30 · нагрузка и HPA

Нажми L и Y. k6 читает каталог через HTTPS, разгоняется до 20, затем до 40 виртуальных пользователей и снижает нагрузку. Покажи CPU, изменение цели HPA, третий Pod и переход в готовность. После окончания k6 покажи число ошибок, выйди через Q. Для подтверждения решения контроллера выполни в том же окне следующие команды.

```bash
kubectl -n damdi describe hpa restaurant-service
kubectl -n damdi get events --field-selector reason=SuccessfulRescale --sort-by=.lastTimestamp
```

**Что сказать.** «Metrics Server отдаёт Kubernetes данные потребления. HPA сравнивает среднюю загрузку CPU с запросом ресурсов Pod. Для сервиса задано 200m, цель 60% соответствует примерно 120m на реплику. При устойчивой нагрузке контроллер может увеличить число реплик с двух до трёх. На графике CPU узла другой знаменатель».

Покажи в CloudWatch **ALB · requests/sec**, **EKS · node CPU**, **EKS · node memory**, HTTP 5xx и CPU PostgreSQL. RPS усреднён за минуту. Сверь время с k6 и долю ошибок. Если точка ещё не поступила, вернись к графику после Terraform. Не обязательно ждать уменьшения реплик на сцене.

### 4:30–6:00 · реальное изменение Terraform

Используй учебный AWS-стенд. Отдельного dev здесь нет. Убедись заранее, что обычный plan чистый, а исходное окно равно 180 минутам. В том же терминале выполни команды по одной.

```bash
terraform -chdir=infra/aws/logging plan -var=dashboard_minutes=15
terraform -chdir=infra/aws/logging apply -var=dashboard_minutes=15
```

Покажи `aws_cloudwatch_dashboard.operations`, изменение start с -PT180M на -PT15M и **0 to add, 1 to change, 0 to destroy**. Только при таком плане и единственном изменении окна введи yes. Открой dashboard_url заново без сохранённого ручного диапазона. Для независимой проверки покажи сохранённое значение через API.

```bash
aws cloudwatch get-dashboard --dashboard-name damdi-operations --query DashboardBody --output text | jq -r .start
```

**Что сказать.** «Terraform вычислил разницу между заданной конфигурацией и текущим состоянием. Изменил только временное окно дашборда. EKS и БД не пересоздавались». После защиты верни штатное окно через `terraform -chdir=infra/aws/logging apply`, проверив обратный diff.

### 6:00–8:00 · вопросы, график и БД

```bash
./scripts/cloud/defense.sh db
```

Покажи MultiAZ, Primary, Standby и Endpoint. «В RDS Multi-AZ основная БД и резервная копия в разных зонах синхронизируются. Приложение подключается через DNS-имя. При переключении соединения могут оборваться, после чего клиентам нужно подключиться повторно». Наличие резервной зоны подтверждает конфигурацию. Факт переключения доказывают события RDS и смена основной зоны.

## Если попросят реально переключить БД

Это отдельное испытание с перерывом доступа к БД. См. [правила перезагрузки Multi-AZ в AWS](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_RebootInstance.html). Оно может выйти за лимит времени. Заранее согласуй паузу, останови k6, убедись, что нет чужой работы и есть актуальная резервная копия. Выполняй только на учебной БД damdi при available, MultiAZ True и двух разных зонах. Сохрани тестовую запись, покажи её до переключения. Запусти probe в другом терминале.

```bash
aws sts get-caller-identity
./scripts/cloud/defense.sh db
aws rds describe-db-instances --db-instance-identifier damdi --query 'DBInstances[0].[DBInstanceArn,LatestRestorableTime,PendingModifiedValues]'
```

Только по запросу комиссии и после проверки аккаунта и БД запусти один раз. Команда инициирует реальный сбой соединений.

```bash
aws rds reboot-db-instance --db-instance-identifier damdi --force-failover --query 'DBInstance.DBInstanceStatus'
```

Повторяй только чтение состояния и событий.

```bash
./scripts/cloud/defense.sh db
aws rds describe-events --source-type db-instance --source-identifier damdi --duration 30 --query 'Events[].[Date,Message]' --output table
```

Дождись смены Primary, события завершения и available. Покажи прежнее DNS-имя, возврат HTTP 200 и прежнюю запись после повторного чтения. Если зона не изменилась, не объявляй тест успешным. Проверь события, не повторяй reboot. Не запускай одновременно удаление Pod.

## Запасные команды

Если терминал не поддерживает curses, используй `./scripts/cloud/defense.sh watch` и `./scripts/cloud/defense.sh probe` для наблюдения, `./scripts/cloud/defense.sh delete-one` и `./scripts/cloud/defense.sh load` для действий. Отдельные команды запускают действие сразу. Для полной сводки k6 с p95 используй load.

## Если что-то пошло не так

| Симптом | Действие |
|---|---|
| TARGETS показывает unknown | Проверь `kubectl top nodes`, `kubectl -n kube-system get deploy metrics-server` и Conditions в describe hpa. После старта подожди поступления метрик. |
| CPU ниже цели | Проверь HTTP 200 и фактический RPS. На репетиции попробуй исходный семиминутный профиль `k6 run -e BASE_URL="https://$(terraform -chdir=infra/aws/dns output -raw hostname)" scripts/cloud/load-test.js`. Ручной scale не доказывает работу HPA. |
| Третий Pod Pending | Через `kubectl -n damdi describe pod ИМЯ` покажи Events. Проверь свободные CPU, память и лимит Pod узла. |
| Нет графиков узлов | Проверь статус аддона, `kubectl -n amazon-cloudwatch logs daemonset/cloudwatch-agent --tail=40` и `aws cloudwatch list-metrics --namespace ContainerInsights --metric-name node_cpu_utilization`. kubectl top позволяет проверить отдельный канал Metrics Server. |
| Есть 5xx | Сверь время с `kubectl -n damdi logs -l app.kubernetes.io/name=restaurant-service --since=5m --tail=30` и CloudWatch Logs → /damdi/eks/app. Для Logs Insights используй запрос ниже. |

```text
fields @timestamp, @logStream, @message
| filter @message like /ERROR/
| sort @timestamp desc
| limit 20
```

На репетиции сохрани скриншоты до и после, события HPA и графики с отметкой времени. Резервные материалы подпиши как репетицию. Существующий [demo-evidence.sh](../../../scripts/cloud/demo-evidence.sh) дополнительно создаёт тестовый заказ и обращается к платному Cost Explorer. Для трёх показов он не требуется. После защиты останови наблюдение через Ctrl+C и закрой учебную сессию по [RUNBOOK](RUNBOOK.md), учитывая, что уничтожение RDS в этом проекте пропускает финальный снимок.
