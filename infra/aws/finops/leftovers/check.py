"""Evening reminder: is anything expensive still running?

Looks for the per-session resources (EKS cluster, RDS database, NAT gateway, load balancer)
and, if any exist, publishes one message to the alert topic, which emails you.
It only reads and notifies: it never stops or deletes anything.
"""
import os

import boto3

REGION = os.environ["AWS_REGION"]
TOPIC = os.environ["TOPIC_ARN"]
HOURLY = {"EKS cluster": 0.10, "RDS database": 0.03, "NAT gateway": 0.06, "Load balancer": 0.03}


def find_leftovers():
    found = []
    for name in boto3.client("eks").list_clusters()["clusters"]:
        found.append(("EKS cluster", name))
    for db in boto3.client("rds").describe_db_instances()["DBInstances"]:
        found.append(("RDS database", db["DBInstanceIdentifier"]))
    nat = boto3.client("ec2").describe_nat_gateways(
        Filters=[{"Name": "state", "Values": ["pending", "available"]}])
    for gw in nat["NatGateways"]:
        found.append(("NAT gateway", gw["NatGatewayId"]))
    for lb in boto3.client("elbv2").describe_load_balancers()["LoadBalancers"]:
        found.append(("Load balancer", lb["LoadBalancerName"]))
    return found


def handler(event, context):
    found = find_leftovers()
    print({"message": "leftovers check", "found": [f"{kind}: {name}" for kind, name in found]})
    if not found:
        return {"leftovers": 0}

    per_hour = sum(HOURLY[kind] for kind, _ in found) + (0.12 if any(k == "EKS cluster" for k, _ in found) else 0)
    lines = "\n".join(f"  - {kind}: {name}" for kind, name in found)
    body = (
        f"Still running in {REGION}:\n{lines}\n\n"
        f"That's roughly ${per_hour:.2f}/hour (${per_hour * 24:.2f}/day) of credit.\n"
        "If the session is over, shut down in this order (docs/cloud/aws/RUNBOOK.md, B5):\n"
        "  helm -n damdi uninstall damdi  ->  wait until no load balancer is left\n"
        "  -> terraform destroy in eks, database, network\n"
        "If you're still working, ignore this email."
    )
    boto3.client("sns").publish(TopicArn=TOPIC, Subject="Damdi: cloud resources still running", Message=body)
    return {"leftovers": len(found)}
