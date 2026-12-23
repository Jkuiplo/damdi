# Отказоустойчивость и масштабирование: что показать

Перед показом: `network`, `database`, `eks` применены, `./scripts/cloud/deploy.sh <tag>` прошёл.

```bash
kubectl -n damdi get pods -o wide   # по 2 копии, на разных узлах
kubectl -n damdi get hpa            # TARGETS должен показывать проценты, не <unknown>
```

## 1. Удаление пода, приложение не останавливается
Терминал 1:
```bash
while true; do curl -s -o /dev/null -w '%{http_code}\n' https://<домен>/api/restaurants?lang=ru; sleep 1; done
```
Терминал 2:
```bash
kubectl -n damdi delete "$(kubectl -n damdi get pod -l app.kubernetes.io/name=restaurant-service -o name | head -1)"
kubectl -n damdi get pods -w
```
Ожидаем: коды 200, появляется новый под.

## 2. HPA под нагрузкой
```bash
k6 run -e BASE_URL=https://<домен> scripts/cloud/load-test.js
kubectl -n damdi get hpa -w        # во втором терминале
```
Ожидаем: REPLICAS у restaurant-service растёт с 2 до 3, после теста через несколько минут падает.
Сохранить: итог k6 (RPS, p95, доля ошибок) и вывод hpa.

## 3. База: реплика в другой AZ и failover
```bash
q='DBInstances[0].[AvailabilityZone,SecondaryAvailabilityZone,MultiAZ,PreferredBackupWindow]'
aws rds describe-db-instances --region ap-southeast-2 --db-instance-identifier damdi --query "$q"
aws rds reboot-db-instance --region ap-southeast-2 --db-instance-identifier damdi --force-failover
aws rds describe-db-instances --region ap-southeast-2 --db-instance-identifier damdi --query "$q"
```
Ожидаем: после переключения зоны поменялись местами. 1-2 минуты запросы могут падать, это нормально.

## 4. Строки кода для преподавателя
| Требование | Где |
|---|---|
| Replica в другой AZ, auto failover | `infra/aws/database/postgres.tf`: `multi_az` |
| Расписание backup | там же: `backup_window`, `backup_retention_period` |
| 2 узла | `infra/aws/eks/variables.tf`: `node_count` |
| HPA | `deploy/helm/damdi/templates/hpa.yaml`, `values-aws.yaml` |
