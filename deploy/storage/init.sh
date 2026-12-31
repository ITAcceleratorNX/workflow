#!/bin/sh
# Бакет и ключ CRM. Ключ умеет только читать, писать и удалять файлы в своём
# бакете: учётные данные администратора приложению не нужны.
set -eu

mcli alias set storage http://storage:9000 "$STORAGE_ROOT_USER" "$STORAGE_ROOT_PASSWORD" >/dev/null
mcli mb --ignore-existing "storage/$STORAGE_BUCKET"

cat > /tmp/policy.json <<JSON
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:ListBucket"],
      "Resource": ["arn:aws:s3:::$STORAGE_BUCKET"]
    },
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": ["arn:aws:s3:::$STORAGE_BUCKET/*"]
    }
  ]
}
JSON

mcli admin policy create storage crm-files /tmp/policy.json
mcli admin user add storage "$STORAGE_ACCESS_KEY" "$STORAGE_SECRET_KEY"

# Повторная привязка той же политики считается ошибкой, поэтому сначала проверяем
case "$(mcli admin user info storage "$STORAGE_ACCESS_KEY")" in
  *crm-files*) ;;
  *) mcli admin policy attach storage crm-files --user "$STORAGE_ACCESS_KEY" ;;
esac

echo "Хранилище готово: бакет $STORAGE_BUCKET"
